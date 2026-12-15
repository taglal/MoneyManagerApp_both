
import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';

import { API_URL } from './api';
import {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
  User
} from '../../models/auth.model';

const TOKEN_KEY = 'mm_token';
const USER_KEY = 'mm_user';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  private readonly authUrl = `${API_URL}/auth`;

  private currentUser = signal<User | null>(this.loadUser());

  user = this.currentUser.asReadonly();

  userName = computed(() => this.currentUser()?.name ?? '');

  login(data: LoginRequest): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.authUrl}/login`, data)
      .pipe(
        tap(response => {
          this.saveSession(response.token, response.user);
        })
      );
  }

  register(data: RegisterRequest): Observable<RegisterResponse> {
    return this.http.post<RegisterResponse>(
      `${this.authUrl}/register`,
      data
    );
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);

    this.currentUser.set(null);
    this.router.navigate(['/login']);
  }

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  isLoggedIn(): boolean {
    const token = this.getToken();

    if (!token) {
      return false;
    }

    try {
      const payload = JSON.parse(
        atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))
      );

      return !payload.exp || payload.exp * 1000 > Date.now();
    } catch {
      return false;
    }
  }

  private saveSession(token: string, user: User): void {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));

    this.currentUser.set(user);
  }

  private loadUser(): User | null {
    try {
      const user = localStorage.getItem(USER_KEY);
      return user ? JSON.parse(user) as User : null;
    } catch {
      return null;
    }
  }
}
