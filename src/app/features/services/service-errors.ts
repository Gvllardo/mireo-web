import { HttpErrorResponse } from '@angular/common/http';
import { ApiError } from '../../core/http/api-error';

export function serviceErrorMessage(error: unknown): string {
  const response = error instanceof ApiError ? error.response : error instanceof HttpErrorResponse ? error : null;
  if (!response) return 'No pudimos completar la solicitud. Inténtalo de nuevo.';
  if (response.error?.code === 'csrf_validation_failed') {
    return 'La verificación de seguridad ha caducado. Inténtalo de nuevo.';
  }
  if (response.status === 0 || response.status >= 500) {
    return 'No pudimos conectar con el servicio. Si estabas guardando, comprueba el catálogo antes de volver a intentarlo.';
  }
  if (response.status === 403) return 'No tienes permisos para administrar los servicios de este negocio.';
  if (response.status === 404) return 'El servicio ya no está disponible en este negocio.';
  const body: unknown = response.error;
  if (body && typeof body === 'object') {
    const data = body as Record<string, unknown>;
    const messages = data['errors'];
    if (messages && typeof messages === 'object') {
      const details = Object.values(messages).flatMap((value: unknown) =>
        Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [],
      );
      if (details.length) return details.join(' ');
    }
    if (typeof data['detail'] === 'string' && data['detail']) return data['detail'];
  }
  return 'No pudimos completar la solicitud. Comprueba los datos e inténtalo de nuevo.';
}
