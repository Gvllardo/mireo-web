import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, finalize, map, Observable, of, Subject, switchMap, takeUntil, tap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import {
  BusinessMembership, Invitation, Professional, ProfessionalService, ProfessionalServiceAssociation,
} from '../../core/professionals/professional.service';
import { membershipErrorMessage, professionalErrorMessage, reactivationErrorMessage } from './professional-errors';
import { NotificationService } from '../../core/notifications/notification.service';
import { ImageDisplay } from '../../shared/image-display/image-display';

type State = 'loading' | 'ready' | 'error';
type Associations = { state: State; items: ProfessionalServiceAssociation[] };
type MemberAction = { kind: 'role' | 'deactivate' | 'reactivate' | 'transfer'; member: BusinessMembership };

@Component({
  imports: [DatePipe, FormsModule, RouterLink, ImageDisplay],
  templateUrl: './professionals-page.html',
  styleUrls: ['./professionals-page.scss', './members-page.scss'],
})
export class ProfessionalsPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ProfessionalService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly contextChanged = new Subject<void>();
  private readonly listReloaded = new Subject<void>();
  private readonly membershipsReloaded = new Subject<void>();
  private readonly invitationsReloaded = new Subject<void>();

  protected readonly tenantId = signal('');
  protected readonly canManage = computed(() => this.auth.activeTenantId()?.toLowerCase() === this.tenantId().toLowerCase()
    && this.auth.memberships().some((m) =>
    m.tenantId.toLowerCase() === this.tenantId().toLowerCase() && m.status === 'Active'
      && (m.role === 'Owner' || m.role === 'Administrator')));
  protected readonly isOwner = computed(() => this.canManage() && this.auth.memberships().some((m) =>
    m.tenantId.toLowerCase() === this.tenantId().toLowerCase() && m.status === 'Active' && m.role === 'Owner'));
  protected readonly memberAction = signal<MemberAction | null>(null);
  protected readonly memberActionError = signal('');
  protected readonly memberSaving = signal(false);
  protected displayName = '';
  protected readonly section = signal<'professionals' | 'members'>('professionals');
  protected readonly membershipState = signal<State>('loading');
  protected readonly membershipError = signal('');
  protected readonly members = signal<BusinessMembership[]>([]);
  protected readonly state = signal<State>('loading');
  protected readonly error = signal('');
  protected readonly people = signal<Professional[]>([]);
  protected readonly search = signal('');
  protected readonly filtered = computed(() => {
    const query = this.search().trim().toLocaleLowerCase('es');
    return this.people().filter((p) => p.displayName.toLocaleLowerCase('es').includes(query));
  });
  protected readonly associations = signal<Record<string, Associations>>({});
  protected readonly invitationState = signal<State>('loading');
  protected readonly invitations = signal<Invitation[]>([]);
  protected readonly invitationError = signal('');
  protected readonly inviting = signal(false);
  protected readonly resendConfirmation = signal<string | null>(null);
  protected readonly resending = signal<string | null>(null);
  protected email = '';

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => this.search.set(params.get('q') ?? ''));
    this.route.parent!.paramMap.pipe(
      map((params) => params.get('tenantId')), filter((id): id is string => !!id),
      distinctUntilChanged(), takeUntilDestroyed(),
    ).subscribe((id) => {
      this.contextChanged.next();
      this.tenantId.set(id);
      this.people.set([]);
      this.associations.set({});
      this.invitations.set([]);
      this.members.set([]);
      this.membershipState.set('loading');
      this.membershipError.set('');
      this.memberAction.set(null);
      this.memberActionError.set('');
      this.displayName = '';
      this.email = '';
      this.invitationError.set('');
      this.resendConfirmation.set(null);
      if (this.canManage()) {
        this.load();
        this.loadInvitations();
        if (this.section() === 'members') this.loadMemberships();
      }
    });
  }

  protected showMembers(): void {
    if (!this.canManage() || this.memberSaving()) return;
    this.cancelMemberAction();
    this.section.set('members');
    this.loadMemberships();
  }

  protected loadMemberships(): void {
    if (!this.canManage()) return;
    this.membershipsReloaded.next();
    this.members.set([]);
    this.membershipState.set('loading');
    this.membershipError.set('');
    this.api.memberships(this.tenantId()).pipe(
      takeUntil(this.membershipsReloaded), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (members) => { this.members.set(members); this.membershipState.set('ready'); },
      error: (error: unknown) => { this.membershipError.set(professionalErrorMessage(error)); this.membershipState.set('error'); },
    });
  }

  protected canChangeRole(member: BusinessMembership): boolean {
    return this.isOwner() && member.status === 'Active' && member.role !== 'Owner';
  }

  protected canDeactivate(member: BusinessMembership): boolean {
    return this.canManage() && member.status === 'Active'
      && (member.role === 'Professional' || (this.isOwner() && member.role === 'Administrator'));
  }

  protected canReactivate(member: BusinessMembership): boolean {
    return this.isOwner() && member.status === 'Inactive' && member.role === 'Administrator';
  }

  protected canTransfer(member: BusinessMembership): boolean {
    return this.isOwner() && member.status === 'Active' && member.role !== 'Owner'
      && member.userId.toLowerCase() !== this.auth.user()?.id.toLowerCase();
  }

  protected startMemberAction(kind: MemberAction['kind'], member: BusinessMembership): void {
    if (this.memberSaving() || !(kind === 'role' ? this.canChangeRole(member)
      : kind === 'deactivate' ? this.canDeactivate(member)
      : kind === 'reactivate' ? this.canReactivate(member) : this.canTransfer(member))) return;
    this.displayName = '';
    this.memberActionError.set('');
    this.memberAction.set({ kind, member });
  }

  protected cancelMemberAction(): void {
    if (this.memberSaving()) return;
    this.memberAction.set(null);
    this.memberActionError.set('');
    this.displayName = '';
  }

  protected confirmMemberAction(): void {
    const action = this.memberAction();
    if (!action || this.memberSaving()) return;
    const { kind, member } = action;
    if (!(kind === 'role' ? this.canChangeRole(member)
      : kind === 'deactivate' ? this.canDeactivate(member)
      : kind === 'reactivate' ? this.canReactivate(member) : this.canTransfer(member))) return;

    let request: Observable<BusinessMembership | void>;
    if (kind === 'role') {
      const role = member.role === 'Administrator' ? 'Professional' : 'Administrator';
      const displayName = this.displayName.trim();
      if (role === 'Professional' && !member.staffMemberId && (!displayName || displayName.length > 200)) {
        this.memberActionError.set('Ingresa un nombre para el perfil profesional de hasta 200 caracteres.');
        return;
      }
      request = this.api.updateMembershipRole(this.tenantId(), member.id, role, displayName || undefined);
    } else if (kind === 'deactivate') {
      request = this.api.deactivateMembership(this.tenantId(), member.id);
    } else if (kind === 'reactivate') {
      request = this.api.reactivateMembership(this.tenantId(), member.id);
    } else {
      request = this.api.transferOwnership(this.tenantId(), member.id);
    }

    this.memberActionError.set('');
    this.memberSaving.set(true);
    let responseReceived = false;
    request.pipe(
      tap(() => { responseReceived = true; }),
      switchMap(() => kind === 'transfer' || (kind !== 'reactivate' && member.userId.toLowerCase() === this.auth.user()?.id.toLowerCase())
        ? this.auth.refreshSession() : of(null)),
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.memberSaving.set(false);
        if (!responseReceived) this.notifications.show('warning',
          'No se pudo confirmar el resultado del cambio. Revisa los miembros del negocio antes de volver a intentarlo.');
      }),
    ).subscribe({
      next: (sessionState) => {
        this.memberAction.set(null);
        this.displayName = '';
        if (sessionState !== null && sessionState !== 'authenticated') {
          this.notifications.show('error', 'El cambio se guardó, pero no pudimos actualizar la sesión. Vuelve a iniciar sesión.');
          return;
        }
        this.notifications.show('success', kind === 'reactivate'
          ? 'Se recuperó el acceso administrativo del miembro.'
          : sessionState === null
          ? 'Los cambios del miembro se guardaron.'
          : 'Los cambios del miembro se guardaron y tus permisos se actualizaron.');
        if (this.canManage()) { this.loadMemberships(); this.load(); }
      },
      error: (error: unknown) => {
        responseReceived = true;
        this.memberActionError.set(kind === 'reactivate' ? reactivationErrorMessage(error) : membershipErrorMessage(error));
      },
    });
  }

  protected load(): void {
    if (!this.canManage()) return;
    this.listReloaded.next();
    this.state.set('loading');
    this.error.set('');
    this.api.list(this.tenantId()).pipe(
      takeUntil(this.listReloaded), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (people) => {
        this.people.set(people);
        this.associations.set({});
        this.state.set('ready');
        people.forEach((person) => this.loadAssociations(person.id));
      },
      error: (error: unknown) => { this.error.set(professionalErrorMessage(error)); this.state.set('error'); },
    });
  }

  protected updateSearch(value: string): void {
    this.search.set(value);
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: { q: value || null }, queryParamsHandling: 'merge', replaceUrl: true,
    });
  }

  protected loadAssociations(id: string): void {
    this.associations.update((all) => ({ ...all, [id]: { state: 'loading', items: [] } }));
    this.api.services(this.tenantId(), id).pipe(
      takeUntil(this.listReloaded), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (items) => this.associations.update((all) => ({ ...all, [id]: { state: 'ready', items } })),
      error: () => this.associations.update((all) => ({ ...all, [id]: { state: 'error', items: [] } })),
    });
  }

  protected hasActiveAssociations(id: string): boolean {
    return !!this.associations()[id]?.items.some((item) => item.associationIsActive);
  }

  protected loadInvitations(): void {
    this.invitationsReloaded.next();
    this.invitationState.set('loading');
    this.invitationError.set('');
    this.api.invitations(this.tenantId()).pipe(
      takeUntil(this.invitationsReloaded), takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (items) => { this.invitations.set(items); this.invitationState.set('ready'); },
      error: (error: unknown) => { this.invitationError.set(professionalErrorMessage(error)); this.invitationState.set('error'); },
    });
  }

  protected invite(): void {
    if (!this.canManage() || this.inviting()) return;
    const email = this.email.trim();
    this.invitationError.set('');
    if (email.length > 256 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.invitationError.set('Ingresa un correo electrónico válido.');
      return;
    }
    this.inviting.set(true);
    this.api.invite(this.tenantId(), email).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef), finalize(() => this.inviting.set(false)),
    ).subscribe({
      next: () => { this.email = ''; this.notifications.show('success', 'Invitación creada y correo puesto en cola para envío.'); this.loadInvitations(); },
      error: (error: unknown) => this.notifications.show('error', professionalErrorMessage(error)),
    });
  }

  protected invitationStatus(invitation: Invitation): string {
    if (invitation.status === 'Pending' && Date.parse(invitation.expiresAt) <= Date.now()) return 'Vencida';
    return { Pending: 'Pendiente', Accepted: 'Aceptada', Expired: 'Vencida', Revoked: 'Revocada' }[invitation.status];
  }

  protected canResend(invitation: Invitation): boolean {
    return invitation.status === 'Pending' && Date.parse(invitation.expiresAt) > Date.now();
  }

  protected resend(invitation: Invitation): void {
    if (!this.canManage() || this.resending() || !this.canResend(invitation)
      || this.resendConfirmation() !== invitation.id) return;
    this.resending.set(invitation.id);
    this.api.resendInvitation(this.tenantId(), invitation.id).pipe(
      takeUntil(this.contextChanged), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.resending.set(null)),
    ).subscribe({
      next: (updated) => {
        this.invitations.update((items) => items.map((item) => item.id === updated.id ? updated : item));
        this.resendConfirmation.set(null);
        this.notifications.show('success', 'Invitación reenviada y correo puesto en cola para envío.');
      },
      error: (error: unknown) => this.notifications.show('error', professionalErrorMessage(error)),
    });
  }
}
