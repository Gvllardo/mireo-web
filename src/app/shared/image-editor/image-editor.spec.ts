import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { NotificationService } from '../../core/notifications/notification.service';
import { ImageEditor } from './image-editor';

describe('Editor de imágenes', () => {
  let requests: HttpTestingController;
  let signature: number[];
  let dimensions: { width: number; height: number };
  let draw: ReturnType<typeof vi.fn>;
  let revoke: (url: string) => void;
  const RealURL = URL;

  beforeEach(() => {
    signature = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10];
    dimensions = { width: 1200, height: 600 };
    draw = vi.fn();
    revoke = vi.fn();
    vi.stubGlobal('URL', class extends RealURL {
      static override createObjectURL(): string { return 'blob:preview'; }
      static override revokeObjectURL(url: string): void { revoke(url); }
    });
    vi.stubGlobal('FileReader', class {
      result: ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      readAsArrayBuffer() { this.result = new Uint8Array(signature).buffer; this.onload?.(); }
    });
    vi.stubGlobal('Image', class {
      naturalWidth = dimensions.width;
      naturalHeight = dimensions.height;
      onload: (() => void) | null = null;
      set src(_url: string) { this.onload?.(); }
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: draw } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => {
      callback(new Blob(['webp'], { type: 'image/webp' }));
    });
    TestBed.configureTestingModule({ imports: [ImageEditor], providers: [provideHttpClient(), provideHttpClientTesting()] });
    requests = TestBed.inject(HttpTestingController);
  });

  afterEach(() => { requests.verify(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  function create(target: 'logo' | 'banner' | 'professional' | 'me' = 'logo', url: string | null = null) {
    const fixture = TestBed.createComponent(ImageEditor);
    fixture.componentRef.setInput('tenantId', 'tenant');
    fixture.componentRef.setInput('target', target);
    fixture.componentRef.setInput('staffId', 'staff');
    fixture.componentRef.setInput('label', 'Imagen');
    fixture.componentRef.setInput('imageUrl', url);
    fixture.detectChanges();
    return fixture;
  }

  function select(element: HTMLElement, file = new File(['image'], 'photo.png', { type: 'image/png' })) {
    const input = element.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
  }

  function click(element: HTMLElement, text: string) {
    const button = [...element.querySelectorAll('button')].find((item) => item.textContent?.trim() === text);
    expect(button, text).toBeTruthy();
    button!.click();
  }

  function range(element: HTMLElement, index: number, value: string) {
    const input = element.querySelectorAll<HTMLInputElement>('input[type=range]')[index];
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  const notices = () => TestBed.inject(NotificationService).notifications();

  it('previsualiza, ajusta y sube el recorte cuadrado con progreso', () => {
    const fixture = create();
    const element = fixture.nativeElement as HTMLElement;
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    select(element);
    fixture.detectChanges();
    expect(element.querySelector('.crop img')?.getAttribute('src')).toBe('blob:preview');
    expect((element.querySelector('.crop') as HTMLElement).style.aspectRatio).toBe('512 / 512');
    range(element, 0, '2');
    range(element, 1, '0');
    range(element, 2, '100');
    click(element, 'Guardar imagen');
    const upload = requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/images/logo`);
    expect(upload.request.method).toBe('PUT');
    expect(upload.request.body instanceof FormData).toBe(true);
    expect(upload.request.reportProgress).toBe(true);
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 300, 300, 300, 0, 0, 512, 512);
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/webp', 0.82);
    upload.event({ type: HttpEventType.UploadProgress, loaded: 50, total: 100 });
    fixture.detectChanges();
    expect(element.querySelector('progress')?.value).toBe(50);
    upload.flush({ imageUrl: '/private/logo.webp' });
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledWith('/private/logo.webp');
    expect(notices()).toEqual([expect.objectContaining({ type: 'success', message: 'Imagen cargada.' })]);
    expect(revoke).toHaveBeenCalledWith('blob:preview');
  });

  it('usa la proporción de banner y permite cancelar sin subir', () => {
    const fixture = create('banner');
    const element = fixture.nativeElement as HTMLElement;
    select(element);
    fixture.detectChanges();
    expect((element.querySelector('.crop') as HTMLElement).style.aspectRatio).toBe('1600 / 600');
    click(element, 'Cancelar');
    fixture.detectChanges();
    expect(element.querySelector('.crop')).toBeNull();
    requests.expectNone(`${environment.apiBaseUrl}/tenants/tenant/images/banner`);
    select(element);
    fixture.detectChanges();
    click(element, 'Guardar imagen');
    expect(draw).toHaveBeenCalledWith(expect.anything(), 0, 75, 1200, 450, 0, 0, 1600, 600);
    requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/images/banner`).flush({ imageUrl: '/banner' });
  });

  it('rechaza contenido falso, tamaño y resolución excesivos', () => {
    const fixture = create();
    const element = fixture.nativeElement as HTMLElement;
    signature = [60, 115, 118, 103];
    select(element);
    fixture.detectChanges();
    expect(notices().at(-1)?.message).toContain('contenido no es');
    select(element, new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' }));
    fixture.detectChanges();
    expect(notices().at(-1)?.message).toContain('hasta 5 MB');
    signature = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10];
    dimensions = { width: 5000, height: 4001 };
    select(element);
    fixture.detectChanges();
    expect(notices().at(-1)?.message).toContain('20 megapíxeles');
  });

  it('confirma eliminación, muestra errores y permite reintentar', () => {
    const fixture = create('me', '/private/photo');
    const element = fixture.nativeElement as HTMLElement;
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    click(element, 'Eliminar imagen');
    fixture.detectChanges();
    const dialog = element.querySelector<HTMLElement>('[role=alertdialog]')!;
    expect(dialog.textContent).toContain('¿Eliminar imagen?');
    click(dialog, 'Eliminar imagen');
    fixture.detectChanges();
    expect(dialog.querySelector<HTMLButtonElement>('.destructive')?.disabled).toBe(true);
    expect(dialog.querySelector('[role=status]')?.textContent).toContain('Eliminando');
    requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/professionals/me/photo`)
      .flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(notices()).toEqual([expect.objectContaining({ type: 'error', message: expect.stringContaining('eliminar') })]);
    expect(element.querySelector('[role=alertdialog]')).toBeTruthy();
    expect(element.querySelector('app-image-display img')?.getAttribute('src')).toBe('/private/photo');
    expect(changed).not.toHaveBeenCalled();
    click(dialog, 'Eliminar imagen');
    requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/professionals/me/photo`).flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(changed).toHaveBeenCalledWith(null);
    expect(element.querySelector('[role=alertdialog]')).toBeNull();
    expect(notices().at(-1)).toEqual(expect.objectContaining({ type: 'success', message: 'Imagen eliminada.' }));
  });

  it('mantiene el recorte si falla una subida y descarta la operación al cambiar de negocio', () => {
    const fixture = create('professional');
    const element = fixture.nativeElement as HTMLElement;
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    select(element);
    fixture.detectChanges();
    click(element, 'Guardar imagen');
    const failed = requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/professionals/staff/photo`);
    failed.flush(null, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(notices()).toEqual([expect.objectContaining({ type: 'error', message: expect.stringContaining('cargar') })]);
    expect(element.querySelector('.crop')).toBeTruthy();
    click(element, 'Guardar imagen');
    const pending = requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/professionals/staff/photo`);
    fixture.componentRef.setInput('tenantId', 'other');
    fixture.detectChanges();
    expect(pending.cancelled).toBe(true);
    expect(element.querySelector('.crop')).toBeNull();
    expect(changed).not.toHaveBeenCalled();
  });

  it('notifica un reemplazo y una respuesta inesperada sin duplicar avisos', () => {
    const fixture = create('logo', '/old');
    const element = fixture.nativeElement as HTMLElement;
    select(element);
    fixture.detectChanges();
    click(element, 'Guardar imagen');
    requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/images/logo`).flush({});
    expect(notices()).toEqual([expect.objectContaining({ type: 'error', message: expect.stringContaining('no devolvió') })]);
    click(element, 'Guardar imagen');
    requests.expectOne(`${environment.apiBaseUrl}/tenants/tenant/images/logo`).flush({ imageUrl: '/new' });
    expect(notices()).toHaveLength(2);
    expect(notices().at(-1)).toEqual(expect.objectContaining({ type: 'success', message: 'Imagen reemplazada.' }));
  });

  it('cancela el diálogo sin enviar solicitudes', () => {
    const fixture = create('banner', '/old');
    const element = fixture.nativeElement as HTMLElement;
    click(element, 'Eliminar imagen');
    fixture.detectChanges();
    click(element.querySelector<HTMLElement>('[role=alertdialog]')!, 'Cancelar');
    fixture.detectChanges();
    expect(element.querySelector('[role=alertdialog]')).toBeNull();
    expect(notices()).toHaveLength(0);
    requests.expectNone(`${environment.apiBaseUrl}/tenants/tenant/images/banner`);
  });
});
