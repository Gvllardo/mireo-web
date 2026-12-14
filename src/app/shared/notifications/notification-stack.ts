import { Component, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NotificationService } from '../../core/notifications/notification.service';

@Component({
  selector: 'app-notification-stack',
  imports: [NgTemplateOutlet],
  templateUrl: './notification-stack.html',
  styleUrl: './notification-stack.scss',
})
export class NotificationStack {
  protected readonly notifications = inject(NotificationService);
}
