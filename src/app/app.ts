import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { NotificationStack } from './shared/notifications/notification-stack';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, NotificationStack],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  constructor() {
    inject(AuthService).initialize().subscribe();
  }
}
