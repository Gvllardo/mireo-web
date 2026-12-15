import { DatePipe } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, finalize, map, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import {
  BusinessMembership, Invitation, Professional, ProfessionalService, ProfessionalServiceAssociation,
} from '../../core/professionals/professional.service';
import { professionalErrorMessage } from './professional-errors';
import { NotificationService } from '../../core/notifications/notification.service';

type State = 'loading' | 'ready' | 'error';
type Associations = { state: State; items: ProfessionalServiceAssociation[] };

@Component({
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './professionals-page.html',
  styleUrl: './professionals-page.scss',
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
    if (!this.canManage()) return;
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
