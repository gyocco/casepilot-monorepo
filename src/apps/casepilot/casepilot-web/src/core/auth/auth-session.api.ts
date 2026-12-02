import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { AppConfigStore } from '../config/app-config';
import type { ProfileEnvelopeResponse, ProvisionProfileResponse } from './auth.models';

@Injectable({ providedIn: 'root' })
export class AuthSessionApi {
  private readonly http = inject(HttpClient);
  private readonly configStore = inject(AppConfigStore);

  private baseUrl(): string {
    return this.configStore.config().apiBaseUrl;
  }

  provisionCurrentUser(): Observable<ProvisionProfileResponse> {
    return this.http.post<ProvisionProfileResponse>(`${this.baseUrl()}/auth/me/provision`, {});
  }

  getCurrentUserProfile(): Observable<ProfileEnvelopeResponse> {
    return this.http.get<ProfileEnvelopeResponse>(`${this.baseUrl()}/auth/me`);
  }
}
