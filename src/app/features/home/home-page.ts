import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Brand } from '../../shared/brand/brand';
import { HomeIllustration } from './home-illustration';

@Component({
  selector: 'app-home-page',
  imports: [Brand, RouterLink, HomeIllustration],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  readonly menuOpen = signal(false);
  readonly year = new Date().getFullYear();

  closeMenu(): void {
    this.menuOpen.set(false);
  }

  onEscape(menuButton: HTMLButtonElement): void {
    if (this.menuOpen()) {
      this.closeMenu();
      menuButton.focus();
    }
  }
}
