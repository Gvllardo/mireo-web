import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, startWith, Subject, switchMap, tap } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { PublicBusinessProfile, PublicBusinessService } from '../../core/public-business/public-business.service';
import { Brand } from '../../shared/brand/brand';
import { PublicBooking } from './public-booking';
import { ImageDisplay } from '../../shared/image-display/image-display';

type ProfileState =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'error' }
  | { kind: 'ready'; profile: PublicBusinessProfile };

@Component({
  selector: 'app-public-business-page',
  imports: [Brand, RouterLink, PublicBooking, ImageDisplay],
  templateUrl: './public-business-page.html',
  styleUrl: './public-business-page.scss',
})
export class PublicBusinessPage {
  private readonly route = inject(ActivatedRoute);
  private readonly business = inject(PublicBusinessService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly retries = new Subject<void>();

  readonly state = signal<ProfileState>({ kind: 'loading' });
  protected readonly failedLogo = signal<string | null>(null);
  protected readonly failedCover = signal<string | null>(null);

  constructor() {
    this.route.paramMap.pipe(
      switchMap((params) =>
        this.retries.pipe(
          startWith(undefined),
          tap(() => this.state.set({ kind: 'loading' })),
          switchMap(() => this.business.profile(params.get('slug') ?? '').pipe(
            map((profile): ProfileState => ({ kind: 'ready', profile })),
            catchError((error: unknown) =>
              of<ProfileState>({ kind: error instanceof ApiError && error.kind === 'not-found' ? 'missing' : 'error' }),
            ),
          )),
        ),
      ),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((state) => this.state.set(state));
  }

  retry(): void {
    this.retries.next();
  }
}
