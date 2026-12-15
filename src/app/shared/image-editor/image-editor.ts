import { HttpEventType } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, OnChanges, OnDestroy, output, signal, SimpleChanges } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ApiError } from '../../core/http/api-error';
import { ImageService, ImageTarget } from '../../core/images/image.service';
import { NotificationService } from '../../core/notifications/notification.service';
import { ConfirmationDialog } from '../confirmation-dialog/confirmation-dialog';
import { ImageDisplay } from '../image-display/image-display';

@Component({
  selector: 'app-image-editor',
  imports: [ImageDisplay, ConfirmationDialog],
  templateUrl: './image-editor.html',
  styleUrl: './image-editor.scss',
})
export class ImageEditor implements OnChanges, OnDestroy {
  readonly tenantId = input.required<string>();
  readonly target = input.required<ImageTarget>();
  readonly staffId = input<string>();
  readonly imageUrl = input<string | null | undefined>();
  readonly editable = input(true);
  readonly label = input.required<string>();
  readonly changed = output<string | null>();
  private readonly images = inject(ImageService);
  private readonly notifications = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private upload?: Subscription;
  private objectUrl: string | null = null;
  private sequence = 0;
  private source: HTMLImageElement | null = null;
  private drag: { x: number; y: number; panX: number; panY: number } | null = null;
  protected readonly preview = signal<string | null>(null);
  protected readonly width = computed(() => this.target() === 'banner' ? 1600 : 512);
  protected readonly height = computed(() => this.target() === 'banner' ? 600 : 512);
  protected readonly aspect = computed(() => `${this.width()} / ${this.height()}`);
  protected readonly sourceWidth = signal(0);
  protected readonly sourceHeight = signal(0);
  protected readonly zoom = signal(1);
  protected readonly panX = signal(50);
  protected readonly panY = signal(50);
  protected readonly busy = signal(false);
  protected readonly progress = signal<number | null>(null);
  protected readonly status = signal('');
  protected readonly deleting = signal(false);
  protected readonly geometry = computed(() => {
    const w = this.sourceWidth(), h = this.sourceHeight();
    if (!w || !h) return { width: 100, height: 100, left: 0, top: 0 };
    const scale = Math.max(this.width() / w, this.height() / h) * this.zoom();
    const width = w * scale / this.width() * 100;
    const height = h * scale / this.height() * 100;
    return { width, height, left: -(width - 100) * this.panX() / 100, top: -(height - 100) * this.panY() / 100 };
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tenantId'] || changes['target'] || changes['staffId']) this.reset();
  }
  ngOnDestroy(): void { this.reset(); }

  protected select(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.busy()) return;
    this.resetPreview();
    this.status.set('');
    this.deleting.set(false);
    if (file.size === 0 || file.size > 5 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      this.fail('Selecciona una imagen JPEG, PNG o WebP de hasta 5 MB.');
      return;
    }
    const sequence = this.sequence;
    const reader = new FileReader();
    reader.onload = () => {
      if (sequence !== this.sequence) return;
      if (!(reader.result instanceof ArrayBuffer) || !this.allowedSignature(new Uint8Array(reader.result))) {
        this.fail('El contenido no es una imagen JPEG, PNG o WebP válida.');
        return;
      }
      this.openImage(file, sequence);
    };
    reader.onerror = () => {
      if (sequence === this.sequence) this.fail('No pudimos leer la imagen seleccionada.');
    };
    try { reader.readAsArrayBuffer(file.slice(0, 12)); }
    catch { this.fail('No pudimos leer la imagen seleccionada.'); }
  }

  private openImage(file: File, sequence: number): void {
    let url: string;
    try { url = URL.createObjectURL(file); }
    catch { this.fail('No pudimos abrir la imagen seleccionada.'); return; }
    this.objectUrl = url;
    const image = new Image();
    image.onload = () => {
      if (sequence !== this.sequence) return;
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > 20_000_000) {
        this.resetPreview();
        this.fail('La imagen supera el límite de 20 megapíxeles.');
        return;
      }
      this.source = image;
      this.sourceWidth.set(image.naturalWidth);
      this.sourceHeight.set(image.naturalHeight);
      this.zoom.set(1);
      this.panX.set(50);
      this.panY.set(50);
      this.preview.set(url);
    };
    image.onerror = () => {
      if (sequence !== this.sequence) return;
      this.resetPreview();
      this.fail('No pudimos abrir la imagen seleccionada.');
    };
    image.src = url;
  }

  private allowedSignature(bytes: Uint8Array): boolean {
    const starts = (signature: number[]) => signature.every((byte, index) => bytes[index] === byte);
    return starts([0xff, 0xd8, 0xff])
      || starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      || (starts([0x52, 0x49, 0x46, 0x46]) && bytes.length >= 12
        && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50);
  }

  protected setRange(field: 'zoom' | 'x' | 'y', event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (field === 'zoom') this.zoom.set(value);
    else if (field === 'x') this.panX.set(value);
    else this.panY.set(value);
  }

  protected pointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.busy()) return;
    this.drag = { x: event.clientX, y: event.clientY, panX: this.panX(), panY: this.panY() };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  protected pointerMove(event: PointerEvent): void {
    if (!this.drag) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const { width, height } = this.geometry();
    if (width > 100 && rect.width) this.panX.set(this.clamp(this.drag.panX - (event.clientX - this.drag.x) / rect.width * 10000 / (width - 100)));
    if (height > 100 && rect.height) this.panY.set(this.clamp(this.drag.panY - (event.clientY - this.drag.y) / rect.height * 10000 / (height - 100)));
  }
  protected pointerUp(): void { this.drag = null; }

  protected confirm(): void {
    if (!this.source || this.busy() || !this.editable()) return;
    const source = this.source;
    const sequence = this.sequence;
    const replacing = !!this.imageUrl();
    const canvas = document.createElement('canvas');
    canvas.width = this.width();
    canvas.height = this.height();
    this.busy.set(true);
    this.status.set('Preparando imagen…');
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas no disponible');
      const scale = Math.max(canvas.width / source.naturalWidth, canvas.height / source.naturalHeight) * this.zoom();
      const cropW = canvas.width / scale, cropH = canvas.height / scale;
      context.drawImage(source, (source.naturalWidth - cropW) * this.panX() / 100,
        (source.naturalHeight - cropH) * this.panY() / 100, cropW, cropH, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (sequence !== this.sequence) return;
        if (!blob || blob.size > 5 * 1024 * 1024 || !['image/webp', 'image/png'].includes(blob.type)) {
          this.busy.set(false);
          this.status.set('');
          this.fail('No pudimos preparar la imagen dentro del límite de 5 MB.');
          return;
        }
        this.status.set('Subiendo imagen…');
        this.progress.set(null);
        this.upload = this.images.upload(this.tenantId(), this.target(), blob, this.staffId())
          .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: (event) => {
              if (event.type === HttpEventType.UploadProgress && event.total) {
                this.progress.set(Math.min(100, Math.round(event.loaded / event.total * 100)));
              } else if (event.type === HttpEventType.Response) {
                if (!event.body?.imageUrl) {
                  this.status.set('');
                  this.fail('El servidor no devolvió la imagen. Recarga antes de reintentar.');
                } else {
                  this.changed.emit(event.body.imageUrl);
                  this.resetPreview();
                  this.status.set('');
                  this.notifications.show('success', replacing ? 'Imagen reemplazada.' : 'Imagen cargada.');
                }
                this.busy.set(false);
              }
            },
            error: (error: unknown) => { this.busy.set(false); this.status.set(''); this.fail(this.errorMessage(error, 'cargar')); },
            complete: () => {
              if (this.busy()) {
                this.busy.set(false);
                this.status.set('');
                this.fail('No recibimos confirmación del servidor. Recarga antes de reintentar.');
              }
            },
          });
      }, 'image/webp', 0.82);
    } catch {
      this.busy.set(false);
      this.status.set('');
      this.fail('Tu navegador no pudo procesar esta imagen.');
    }
  }

  protected remove(): void {
    if (this.busy() || !this.editable()) return;
    this.busy.set(true);
    this.status.set('Eliminando imagen…');
    this.upload = this.images.delete(this.tenantId(), this.target(), this.staffId())
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.busy.set(false);
          this.deleting.set(false);
          this.changed.emit(null);
          this.status.set('');
          this.notifications.show('success', 'Imagen eliminada.');
        },
        error: (error: unknown) => { this.busy.set(false); this.status.set(''); this.fail(this.errorMessage(error, 'eliminar')); },
      });
  }
  protected cancel(): void { if (!this.busy()) this.resetPreview(); }
  private reset(): void {
    this.upload?.unsubscribe();
    this.resetPreview();
    this.busy.set(false);
    this.progress.set(null);
    this.deleting.set(false);
    this.status.set('');
  }
  private resetPreview(): void {
    this.sequence++;
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
    this.source = null;
    this.preview.set(null);
    this.drag = null;
  }
  private clamp(value: number): number { return Math.min(100, Math.max(0, value)); }
  private fail(message: string): void { this.notifications.show('error', message); }
  private errorMessage(error: unknown, action: 'cargar' | 'eliminar'): string {
    if (error instanceof ApiError) {
      if (error.kind === 'forbidden' || error.kind === 'unauthorized') return 'No tienes permiso o tu sesión expiró.';
      if (error.kind === 'rate-limited') return 'Demasiadas solicitudes. Espera e inténtalo nuevamente.';
      if (action === 'cargar' && (error.kind === 'bad-request' || error.response.status === 413)) return 'La imagen no cumple los requisitos.';
    }
    return `No pudimos ${action} la imagen. El resultado podría haber cambiado; recarga antes de reintentar.`;
  }
}
