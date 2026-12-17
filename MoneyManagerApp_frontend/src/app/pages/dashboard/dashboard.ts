
import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';

import { AuthService } from '../../core/services/auth.service';
import { API_URL } from '../../core/services/api';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css'
})
export class Dashboard implements OnInit {

  private http = inject(HttpClient);

  constructor(public authService: AuthService) {}

  dashboardData: any = null;

  loading = true;
  errorMessage = '';

  ngOnInit(): void {
    this.loadDashboard();
  }

  loadDashboard(): void {
    this.loading = true;
    this.errorMessage = '';

    this.http.get<any>(`${API_URL}/statistics/dashboard`)
      .subscribe({
        next: (response) => {
          this.dashboardData = response.data ?? response;
          this.loading = false;

          console.log('Dashboard adatok:', this.dashboardData);
        },
        error: (error) => {
          console.error('Dashboard betöltési hiba:', error);

          this.errorMessage =
            error.error?.message ||
            'Nem sikerült betölteni a Dashboard adatait.';

          this.loading = false;
        }
      });
  }
}
