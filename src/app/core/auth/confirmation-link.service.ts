import { DOCUMENT, Location } from '@angular/common';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class ConfirmationLinkService {
  private readonly location = inject(Location);
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changesSubject = new Subject<void>();
  readonly changes = this.changesSubject.asObservable();
  private credentials: { userId: string; token: string } | null = null;
  private initialized = false;

  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.capture();
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (!(event instanceof NavigationEnd)) return;
      const url = event.urlAfterRedirects;
      if (!url.startsWith('/auth/confirm-email#') && !url.startsWith('/auth/confirm-email?'))
        return;
      const hash = url.indexOf('#');
      if (hash === -1) return;
      const cleanUrl = url.slice(0, hash);
      this.location.replaceState(cleanUrl);
      void this.router.navigateByUrl(cleanUrl, { replaceUrl: true });
    });
    const handleNavigation = (event: Event) => {
      if (!this.capture()) return;
      event.stopImmediatePropagation();
      const cleanUrl = this.location.path(false);
      if (this.router.url !== cleanUrl) {
        void this.router.navigateByUrl(cleanUrl, { replaceUrl: true });
      }
    };
    this.document.defaultView?.addEventListener('popstate', handleNavigation, true);
    this.document.defaultView?.addEventListener('hashchange', handleNavigation, true);
    this.destroyRef.onDestroy(() => {
      this.document.defaultView?.removeEventListener('popstate', handleNavigation, true);
      this.document.defaultView?.removeEventListener('hashchange', handleNavigation, true);
    });
  }

  capture(): boolean {
    const rawUrl = this.location.path(true);
    const hash = rawUrl.indexOf('#');
    const cleanUrl = hash === -1 ? rawUrl : rawUrl.slice(0, hash);
    if (cleanUrl.split('?')[0] !== '/auth/confirm-email' || hash === -1) return false;

    const params = new URLSearchParams(rawUrl.slice(hash + 1));
    const userId = params.get('userId');
    const token = params.get('token');
    this.location.replaceState(cleanUrl);
    this.credentials =
      userId && token && params.getAll('userId').length === 1 && params.getAll('token').length === 1
        ? { userId, token }
        : null;
    this.changesSubject.next();
    return true;
  }

  take(): { userId: string; token: string } | null {
    const credentials = this.credentials;
    this.credentials = null;
    return credentials;
  }
}
