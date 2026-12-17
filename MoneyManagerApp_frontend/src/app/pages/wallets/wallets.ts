
import {
  Component,
  OnInit,
  inject,
  ChangeDetectorRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

import { API_URL } from '../../core/services/api';

interface Wallet {
  id: number;
  name: string;
  description: string | null;
  opening_balance: number;
  balance: number;
  currency: string;
}

@Component({
  selector: 'app-wallets',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './wallets.html',
  styleUrl: './wallets.css'
})
export class Wallets implements OnInit {

  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);

  wallets: Wallet[] = [];

  loading = false;
  errorMessage = '';
  successMessage = '';
  saving = false;

  showForm = false;
  editingId: number | null = null;

  form = {
    name: '',
    description: '',
    opening_balance: 0,
    currency: 'HUF'
  };

  ngOnInit(): void {
    this.loadWallets();
  }

  // Pénztárcák betöltése
  loadWallets(): void {
    this.loading = true;
    this.errorMessage = '';

    this.http.get<any>(`${API_URL}/wallets`).subscribe({
      next: (response) => {
        this.wallets = response.wallets ?? [];
        this.loading = false;

        console.log('Betöltött pénztárcák:', this.wallets);

        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Wallet loading error:', error);

        this.errorMessage =
          error.error?.message ||
          'Nem sikerült betölteni a pénztárcákat.';

        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  // Új pénztárca létrehozása
  openCreateForm(): void {
    this.editingId = null;

    this.form = {
      name: '',
      description: '',
      opening_balance: 0,
      currency: 'HUF'
    };

    this.showForm = true;
    this.errorMessage = '';
    this.successMessage = '';
  }

  // Pénztárca szerkesztése
  openEditForm(wallet: Wallet): void {
    this.editingId = wallet.id;

    this.form = {
      name: wallet.name,
      description: wallet.description ?? '',
      opening_balance: Number(wallet.opening_balance),
      currency: wallet.currency
    };

    this.showForm = true;
    this.errorMessage = '';
    this.successMessage = '';
  }

  // Űrlap bezárása
  closeForm(): void {
    this.showForm = false;
    this.editingId = null;
  }

  // Pénztárca mentése
  saveWallet(): void {
    if (this.saving) return;

    if (!this.form.name.trim()) {
      this.errorMessage = 'A pénztárca neve kötelező!';
      return;
    }

    this.saving = true;
    this.errorMessage = '';
    this.successMessage = '';

    const request = this.editingId
      ? this.http.put<any>(
          `${API_URL}/wallets/${this.editingId}`,
          this.form
        )
      : this.http.post<any>(
          `${API_URL}/wallets`,
          this.form
        );

    request.subscribe({
      next: (response) => {
        this.successMessage = response.message;
        this.saving = false;

        this.closeForm();
        this.loadWallets();

        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Wallet save error:', error);

        this.errorMessage =
          error.error?.message ||
          'Nem sikerült menteni a pénztárcát.';

        this.saving = false;
        this.cdr.detectChanges();
      }
    });
  }

  // Pénztárca törlése
  deleteWallet(wallet: Wallet): void {
    if (!confirm(
      `Biztosan törlöd ezt a pénztárcát: ${wallet.name}?`
    )) {
      return;
    }

    this.http.delete<any>(
      `${API_URL}/wallets/${wallet.id}`
    ).subscribe({
      next: (response) => {
        this.successMessage = response.message;
        this.loadWallets();
      },
      error: (error) => {
        console.error('Wallet delete error:', error);

        this.errorMessage =
          error.error?.message ||
          'Nem sikerült törölni a pénztárcát.';
      }
    });
  }
}
