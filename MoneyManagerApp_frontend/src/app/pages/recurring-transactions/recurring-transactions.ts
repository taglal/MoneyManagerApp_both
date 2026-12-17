
import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../../core/services/api';

interface Wallet {
  id: number;
  name: string;
  currency: string;
}

interface Category {
  id: number;
  name: string;
  category_type: 'income' | 'expense';
  icon: string | null;
  color: string | null;
}

interface RecurringTransaction {
  id: number;
  wallet_id: number;
  wallet_name: string;
  wallet_currency: string;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  type: 'income' | 'expense';
  amount: number;
  note: string | null;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  start_date: string;
  end_date: string | null;
  next_due: string;
  active: number;
}

@Component({
  selector: 'app-recurring-transactions',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './recurring-transactions.html',
  styleUrl: './recurring-transactions.css'
})
export class RecurringTransactions implements OnInit {
  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);

  recurringTransactions: RecurringTransaction[] = [];
  wallets: Wallet[] = [];
  categories: Category[] = [];

  loading = false;
  saving = false;

  errorMessage = '';
  successMessage = '';

  showForm = false;
  editingId: number | null = null;

  filterType = 'all';
  filterStatus = 'all';

  form = {
    wallet_id: '',
    category_id: '',
    type: 'expense' as 'income' | 'expense',
    amount: '',
    note: '',
    frequency: 'monthly' as 'daily' | 'weekly' | 'monthly' | 'yearly',
    start_date: new Date().toISOString().slice(0, 10),
    end_date: ''
  };

  ngOnInit(): void {
    this.loadWallets();
    this.loadCategories();
    this.loadRecurringTransactions();
  }

  get filteredTransactions(): RecurringTransaction[] {
    return this.recurringTransactions.filter(item => {
      const typeMatch =
        this.filterType === 'all' || item.type === this.filterType;

      const statusMatch =
        this.filterStatus === 'all' ||
        (this.filterStatus === 'active' && Number(item.active) === 1) ||
        (this.filterStatus === 'inactive' && Number(item.active) === 0);

      return typeMatch && statusMatch;
    });
  }

  get activeCount(): number {
    return this.recurringTransactions.filter(
      item => Number(item.active) === 1
    ).length;
  }

  get inactiveCount(): number {
    return this.recurringTransactions.filter(
      item => Number(item.active) === 0
    ).length;
  }

  loadWallets(): void {
    this.http.get<any>(`${API_URL}/wallets`).subscribe({
      next: response => {
        this.wallets = response.wallets ?? [];
        this.cdr.detectChanges();
      },
      error: () => {
        this.errorMessage = 'Nem sikerült betölteni a pénztárcákat.';
        this.cdr.detectChanges();
      }
    });
  }

  loadCategories(): void {
    this.http.get<any>(`${API_URL}/categories`).subscribe({
      next: response => {
        this.categories = response.categories ?? [];
        this.cdr.detectChanges();
      },
      error: () => {
        this.errorMessage = 'Nem sikerült betölteni a kategóriákat.';
        this.cdr.detectChanges();
      }
    });
  }

  loadRecurringTransactions(): void {
    this.loading = true;
    this.errorMessage = '';

    this.http.get<any>(`${API_URL}/recurring`).subscribe({
      next: response => {
        this.recurringTransactions = response.recurringTransactions ?? [];
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: error => {
        this.errorMessage =
          error.error?.message ??
          'Nem sikerült betölteni az ismétlődő tranzakciókat.';
        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  openCreateForm(): void {
    this.editingId = null;

    this.form = {
      wallet_id: '',
      category_id: '',
      type: 'expense',
      amount: '',
      note: '',
      frequency: 'monthly',
      start_date: new Date().toISOString().slice(0, 10),
      end_date: ''
    };

    this.errorMessage = '';
    this.showForm = true;
  }

  openEditForm(item: RecurringTransaction): void {
    this.editingId = item.id;

    this.form = {
      wallet_id: String(item.wallet_id),
      category_id: item.category_id ? String(item.category_id) : '',
      type: item.type,
      amount: String(item.amount),
      note: item.note ?? '',
      frequency: item.frequency,
      start_date: item.start_date?.slice(0, 10) ?? '',
      end_date: item.end_date?.slice(0, 10) ?? ''
    };

    this.errorMessage = '';
    this.showForm = true;
  }

  closeForm(): void {
    if (this.saving) return;

    this.showForm = false;
    this.editingId = null;
  }

  onTypeChange(): void {
    this.form.category_id = '';
  }

  get availableCategories(): Category[] {
    return this.categories.filter(
      category => category.category_type === this.form.type
    );
  }

  saveRecurringTransaction(): void {
    if (this.saving) return;

    if (!this.form.wallet_id) {
      this.errorMessage = 'Válassz pénztárcát!';
      return;
    }

    if (!this.form.amount || Number(this.form.amount) <= 0) {
      this.errorMessage = 'Adj meg érvényes összeget!';
      return;
    }

    if (!this.form.start_date) {
      this.errorMessage = 'A kezdő dátum kötelező!';
      return;
    }

    if (
      this.form.end_date &&
      this.form.end_date < this.form.start_date
    ) {
      this.errorMessage = 'A befejező dátum nem lehet korábbi a kezdő dátumnál!';
      return;
    }

    const body = {
      wallet_id: Number(this.form.wallet_id),
      category_id: this.form.category_id
        ? Number(this.form.category_id)
        : null,
      type: this.form.type,
      amount: Number(this.form.amount),
      note: this.form.note.trim() || null,
      frequency: this.form.frequency,
      start_date: this.form.start_date,
      end_date: this.form.end_date || null
    };

    this.saving = true;
    this.errorMessage = '';

    const request = this.editingId
      ? this.http.put(
          `${API_URL}/recurring/${this.editingId}`,
          body
        )
      : this.http.post(`${API_URL}/recurring`, body);

    request.subscribe({
      next: () => {
        this.successMessage = this.editingId
          ? 'Ismétlődő tranzakció sikeresen módosítva!'
          : 'Ismétlődő tranzakció sikeresen létrehozva!';

        this.saving = false;
        this.showForm = false;
        this.editingId = null;

        this.loadRecurringTransactions();
        this.cdr.detectChanges();
      },
      error: error => {
        this.errorMessage =
          error.error?.message ??
          'Hiba történt az ismétlődő tranzakció mentésekor.';

        this.saving = false;
        this.cdr.detectChanges();
      }
    });
  }

  toggleStatus(item: RecurringTransaction): void {
    const newStatus = Number(item.active) === 1 ? 0 : 1;

    this.http.patch(
      `${API_URL}/recurring/${item.id}/status`,
      { active: newStatus }
    ).subscribe({
      next: () => {
        this.successMessage = newStatus
          ? 'Ismétlődés sikeresen aktiválva!'
          : 'Ismétlődés sikeresen szüneteltetve!';

        this.loadRecurringTransactions();
      },
      error: error => {
        this.errorMessage =
          error.error?.message ??
          'Nem sikerült módosítani az ismétlődés állapotát.';

        this.cdr.detectChanges();
      }
    });
  }

  deleteRecurringTransaction(item: RecurringTransaction): void {
    const confirmed = confirm(
      `Biztosan törölni szeretnéd ezt az ismétlődő tranzakciót?`
    );

    if (!confirmed) return;

    this.http.delete(
      `${API_URL}/recurring/${item.id}`
    ).subscribe({
      next: () => {
        this.successMessage = 'Ismétlődő tranzakció sikeresen törölve!';
        this.loadRecurringTransactions();
      },
      error: error => {
        this.errorMessage =
          error.error?.message ??
          'Nem sikerült törölni az ismétlődő tranzakciót.';

        this.cdr.detectChanges();
      }
    });
  }

  getFrequencyLabel(frequency: string): string {
    const labels: Record<string, string> = {
      daily: 'Naponta',
      weekly: 'Hetente',
      monthly: 'Havonta',
      yearly: 'Évente'
    };

    return labels[frequency] ?? frequency;
  }

  formatAmount(amount: number, currency = 'HUF'): string {
    return new Intl.NumberFormat('hu-HU', {
      style: 'currency',
      currency
    }).format(Number(amount));
  }

  isActive(item: RecurringTransaction): boolean {
    return Number(item.active) === 1;
  }
}
