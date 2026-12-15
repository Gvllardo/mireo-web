import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { distinctUntilChanged, filter, map, Subject, takeUntil } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { Professional, ProfessionalService } from '../../core/professionals/professional.service';
import { professionalErrorMessage } from './professional-errors';

@Component({
  imports: [RouterLink],
  templateUrl: './availability-page.html',
  styleUrl: './professionals-page.scss',
})
export class AvailabilityPage {
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly api = inject(ProfessionalService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reloaded = new Subject<void>();
  protected readonly tenantId = signal('');
  protected readonly canManage = computed(() => this.auth.memberships().some((m) =>
    m.tenantId.toLowerCase() === this.tenantId().toLowerCase() && m.status === 'Active'
      && (m.role === 'Owner' || m.role === 'Administrator')));
  protected readonly state = signal<'loading' | 'ready' | 'error'>('loading');
  protected readonly people = signal<Professional[]>([]);
  protected readonly error = signal('');

  constructor() {
    this.route.parent!.paramMap.pipe(
      map((params) => params.get('tenantId')), filter((id): id is string => !!id),
      distinctUntilChanged(), takeUntilDestroyed(),
    ).subscribe((id) => {
      this.reloaded.next();
      this.tenantId.set(id);
      this.people.set([]);
      if (this.canManage()) this.load();
    });
  }

  protected load(): void {
    if (!this.canManage()) return;
    this.reloaded.next();
    this.state.set('loading');
    this.error.set('');
    this.api.list(this.tenantId()).pipe(takeUntil(this.reloaded), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (people) => { this.people.set(people); this.state.set('ready'); },
      error: (error: unknown) => { this.error.set(professionalErrorMessage(error)); this.state.set('error'); },
    });
  }
}
