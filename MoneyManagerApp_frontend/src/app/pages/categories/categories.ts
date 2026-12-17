
import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { API_URL } from '../../core/services/api';

interface Category {
  id: number;
  user_id: number | null;
  name: string;
  category_type: 'income' | 'expense';
  icon: string | null;
  color: string | null;
  is_default: number;
}

@Component({
  selector: 'app-categories',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './categories.html',
  styleUrl: './categories.css'
})
export class Categories implements OnInit {

  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);

  categories: Category[] = [];

  loading = false;
  saving = false;

  errorMessage = '';
  successMessage = '';

  showForm = false;
  editingId: number | null = null;

  filterType = 'all';

  form = {
    name: '',
    category_type: 'expense' as 'income' | 'expense',
    icon: 'tag',
    color: '#DC2626'
  };

  ngOnInit(): void {
    this.loadCategories();
  }

  get filteredCategories(): Category[] {
    if (this.filterType === 'all') {
      return this.categories;
    }

    return this.categories.filter(
      category => category.category_type === this.filterType
    );
  }

  get incomeCategories(): number {
    return this.categories.filter(
      category => category.category_type === 'income'
    ).length;
  }

  get expenseCategories(): number {
    return this.categories.filter(
      category => category.category_type === 'expense'
    ).length;
  }

  loadCategories(): void {
    this.loading = true;
    this.errorMessage = '';

    this.http.get<any>(`${API_URL}/categories`).subscribe({
      next: (response) => {
        this.categories = response.categories ?? [];
        this.loading = false;
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.errorMessage =
          error.error?.message ?? 'Nem sikerült betölteni a kategóriákat.';

        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  openCreateForm(): void {
    this.editingId = null;

    this.form = {
      name: '',
      category_type: 'expense',
      icon: 'tag',
      color: '#DC2626'
    };

    this.errorMessage = '';
    this.showForm = true;
  }

  openEditForm(category: Category): void {
    if (Number(category.is_default) === 1) {
      return;
    }

    this.editingId = category.id;

    this.form = {
      name: category.name,
      category_type: category.category_type,
      icon: category.icon ?? 'tag',
      color: category.color ?? '#DC2626'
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
    this.form.color =
      this.form.category_type === 'income'
        ? '#16A34A'
        : '#DC2626';
  }

  saveCategory(): void {
    if (this.saving) return;

    if (!this.form.name.trim()) {
      this.errorMessage = 'A kategória neve kötelező!';
      return;
    }

    const body = {
      name: this.form.name.trim(),
      category_type: this.form.category_type,
      icon: this.form.icon.trim() || null,
      color: this.form.color || null
    };

    this.saving = true;
    this.errorMessage = '';

    const request = this.editingId
      ? this.http.put(
          `${API_URL}/categories/${this.editingId}`,
          body
        )
      : this.http.post(`${API_URL}/categories`, body);

    request.subscribe({
      next: () => {
        this.successMessage = this.editingId
          ? 'Kategória sikeresen módosítva!'
          : 'Kategória sikeresen létrehozva!';

        this.saving = false;
        this.showForm = false;
        this.editingId = null;

        this.loadCategories();
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.errorMessage =
          error.error?.message ?? 'Hiba történt a kategória mentésekor.';

        this.saving = false;
        this.cdr.detectChanges();
      }
    });
  }

  deleteCategory(category: Category): void {
    if (Number(category.is_default) === 1) {
      return;
    }

    const confirmed = confirm(
      `Biztosan törölni szeretnéd a(z) "${category.name}" kategóriát?`
    );

    if (!confirmed) return;

    this.http.delete(
      `${API_URL}/categories/${category.id}`
    ).subscribe({
      next: () => {
        this.successMessage = 'Kategória sikeresen törölve!';
        this.loadCategories();
      },
      error: (error) => {
        this.errorMessage =
          error.error?.message ?? 'Nem sikerült törölni a kategóriát.';

        this.cdr.detectChanges();
      }
    });
  }

  isDefault(category: Category): boolean {
    return Number(category.is_default) === 1;
  }
}
