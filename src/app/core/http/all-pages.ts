import { HttpClient } from '@angular/common/http';
import { EMPTY, expand, Observable, reduce, throwError } from 'rxjs';

interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
}

export function allPages<T>(
  http: HttpClient,
  url: string,
  filters: Record<string, string> = {},
): Observable<T[]> {
  const getPage = (page: number) => http.get<Page<T>>(url, {
    params: { ...filters, page, pageSize: 100 },
  });
  return getPage(1).pipe(
    expand((result) =>
      result.page * result.pageSize < result.totalCount
        ? result.items.length > 0 && result.pageSize > 0
          ? getPage(result.page + 1)
          : throwError(() => new Error('La API devolvió una página incompleta.'))
        : EMPTY,
    ),
    reduce((items, result) => [...items, ...result.items], [] as T[]),
  );
}
