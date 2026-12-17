
import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../../core/services/api';

interface Wallet {
  id: number;
  name: string;
  currency: string;
  balance?: number;
}

interface Category {
  id: number;
  name: string;
  category_type: 'income' | 'expense';
  color: string;
  icon: string;
}

interface Transaction {
  id: number;
  wallet_id: number;
  wallet_name: string;
  wallet_currency: string;
  category_id: number | null;
  category_name: string | null;
  category_color: string | null;
  category_icon: string | null;
  amount: number;
  type: 'income' | 'expense';
  note: string | null;
  transaction_date: string;
  created_at: string;
}

@Component({
  selector: 'app-transactions',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './transactions.html',
  styleUrl: './transactions.css'
})
export class Transactions implements OnInit {

  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);

  transactions: Transaction[] = [];
  wallets: Wallet[] = [];
  categories: Category[] = [];

  loading = false;
  saving = false;

  errorMessage = '';
  successMessage = '';

  showForm = false;
  editingId: number | null = null;

  // Szűrők
  filterWallet = '';
  filterCategory = '';
  filterType = '';
  search = '';
  startDate = '';
  endDate = '';

  // Lapozás
  currentPage = 1;
  limit = 10;
  total = 0;
  totalPages = 0;

  // Összesítések
  totalIncome = 0;
  totalExpense = 0;

  // Rendezés
  sort = 'transaction_date';
  order = 'DESC';

  // Űrlap
  form = {
    wallet_id: '',
    category_id: '',
    type: 'expense' as 'income' | 'expense',
    amount: 0,
    note: '',
    transaction_date: this.getToday()
  };

  ngOnInit(): void {
    this.loadWallets();
    this.loadCategories();
    this.loadTransactions();
  }

  getToday(): string {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  loadWallets(): void {
    this.http.get<any>(`${API_URL}/wallets`).subscribe({
      next: (response) => {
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
      next: (response) => {
        this.categories = response.categories ?? [];
        this.cdr.detectChanges();
      },
      error: () => {
        this.errorMessage = 'Nem sikerült betölteni a kategóriákat.';
        this.cdr.detectChanges();
      }
    });
  }

  loadTransactions(): void {
    this.loading = true;
    this.errorMessage = '';

    const params: any = {
      page: this.currentPage,
      limit: this.limit,
      sort: this.sort,
      order: this.order
    };

    if (this.filterWallet) {
      params.wallet_id = this.filterWallet;
    }

    if (this.filterCategory) {
      params.category_id = this.filterCategory;
    }

    if (this.filterType) {
      params.type = this.filterType;
    }

    if (this.startDate) {
      params.start_date = this.startDate;
    }

    if (this.endDate) {
      params.end_date = this.endDate;
    }

    if (this.search.trim()) {
      params.search = this.search.trim();
    }

    this.http.get<any>(`${API_URL}/transactions`, { params }).subscribe({
      next: (response) => {
        this.transactions = response.transactions ?? [];

        this.total = response.pagination?.total ?? 0;
        this.totalPages = response.pagination?.totalPages ?? 0;

        this.totalIncome = Number(response.totals?.income ?? 0);
        this.totalExpense = Number(response.totals?.expense ?? 0);

        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.errorMessage =
          error.error?.message ?? 'Nem sikerült betölteni a tranzakciókat.';

        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  get filteredCategories(): Category[] {
    return this.categories.filter(
      category => category.category_type === this.form.type
    );
  }

  openCreateForm(): void {
    this.editingId = null;

    this.form = {
      wallet_id: this.wallets.length ? String(this.wallets[0].id) : '',
      category_id: '',
      type: 'expense',
      amount: 0,
      note: '',
      transaction_date: this.getToday()
    };

    this.showForm = true;
    this.errorMessage = '';
    this.successMessage = '';
  }

  openEditForm(transaction: Transaction): void {
    this.editingId = transaction.id;

    this.form = {
      wallet_id: String(transaction.wallet_id),
      category_id: transaction.category_id
        ? String(transaction.category_id)
        : '',
      type: transaction.type,
      amount: Number(transaction.amount),
      note: transaction.note ?? '',
      transaction_date: transaction.transaction_date
        ? transaction.transaction_date.substring(0, 10)
        : this.getToday()
    };

    this.showForm = true;
    this.errorMessage = '';
    this.successMessage = '';
  }

  closeForm(): void {
    if (this.saving) return;

    this.showForm = false;
    this.editingId = null;
  }

  onTypeChange(): void {
    const selectedCategory = this.categories.find(
      category => String(category.id) === this.form.category_id
    );

    if (
      selectedCategory &&
      selectedCategory.category_type !== this.form.type
    ) {
      this.form.category_id = '';
    }
  }

  saveTransaction(): void {
    if (this.saving) return;

    if (!this.form.wallet_id) {
      this.errorMessage = 'Válassz pénztárcát!';
      return;
    }

    if (!this.form.amount || this.form.amount <= 0) {
      this.errorMessage = 'Az összegnek nagyobbnak kell lennie nullánál!';
      return;
    }

    if (!this.form.transaction_date) {
      this.errorMessage = 'Válassz dátumot!';
      return;
    }

    const body = {
      wallet_id: Number(this.form.wallet_id),
      category_id: this.form.category_id
        ? Number(this.form.category_id)
        : null,
      type: this.form.type,
      amount: Number(this.form.amount),
      note: this.form.note.trim(),
      transaction_date: this.form.transaction_date
    };

    this.saving = true;
    this.errorMessage = '';

    const request = this.editingId
      ? this.http.put(
          `${API_URL}/transactions/${this.editingId}`,
          body
        )
      : this.http.post(`${API_URL}/transactions`, body);

    request.subscribe({
      next: () => {
        this.successMessage = this.editingId
          ? 'Tranzakció sikeresen módosítva!'
          : 'Tranzakció sikeresen létrehozva!';

        this.saving = false;
        this.showForm = false;
        this.editingId = null;
        this.currentPage = 1;

        this.loadTransactions();
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.errorMessage =
          error.error?.message ?? 'Hiba történt a mentés során.';

        this.saving = false;
        this.cdr.detectChanges();
      }
    });
  }

  deleteTransaction(transaction: Transaction): void {
    const confirmed = confirm(
      `Biztosan törölni szeretnéd ezt a tranzakciót?`
    );

    if (!confirmed) return;

    this.http.delete(
      `${API_URL}/transactions/${transaction.id}`
    ).subscribe({
      next: () => {
        this.successMessage = 'Tranzakció sikeresen törölve!';

        if (this.transactions.length === 1 && this.currentPage > 1) {
          this.currentPage--;
        }

        this.loadTransactions();
      },
      error: (error) => {
        this.errorMessage =
          error.error?.message ?? 'Nem sikerült törölni a tranzakciót.';

        this.cdr.detectChanges();
      }
    });
  }

  applyFilters(): void {
    this.currentPage = 1;
    this.loadTransactions();
  }

  clearFilters(): void {
    this.filterWallet = '';
    this.filterCategory = '';
    this.filterType = '';
    this.search = '';
    this.startDate = '';
    this.endDate = '';

    this.currentPage = 1;
    this.loadTransactions();
  }

  changePage(page: number): void {
    if (page < 1 || page > this.totalPages) return;

    this.currentPage = page;
    this.loadTransactions();
  }

  changeSort(field: string): void {
    if (this.sort === field) {
      this.order = this.order === 'ASC' ? 'DESC' : 'ASC';
    } else {
      this.sort = field;
      this.order = 'DESC';
    }

    this.currentPage = 1;
    this.loadTransactions();
  }

  getAmountClass(type: string): string {
    return type === 'income' ? 'income' : 'expense';
  }

  formatAmount(amount: number): string {
    return new Intl.NumberFormat('hu-HU').format(Number(amount));
  }
}
