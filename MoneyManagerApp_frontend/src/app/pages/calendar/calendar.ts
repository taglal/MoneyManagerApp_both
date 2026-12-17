
import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpParams } from '@angular/common/http';
import { FullCalendarModule } from '@fullcalendar/angular';
import { CalendarOptions, EventInput } from '@fullcalendar/core';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import { API_URL } from '../../core/services/api';

interface Wallet {
  id: number;
  name: string;
  currency: string;
}

interface CalendarEvent {
  id: number;
  event_type: 'transaction' | 'transfer' | 'planned';
  event_date: string;
  type?: 'income' | 'expense';
  amount?: number;
  note?: string | null;
  wallet_name?: string;
  wallet_currency?: string;
  category_name?: string | null;
  category_color?: string | null;
  source_wallet_name?: string;
  target_wallet_name?: string;
  sent_amount?: number;
  received_amount?: number;
  status: string;
  frequency?: string;
}

@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [CommonModule, FormsModule, FullCalendarModule],
  templateUrl: './calendar.html',
  styleUrl: './calendar.css'
})
export class Calendar implements OnInit {
  private http = inject(HttpClient);
  private cdr = inject(ChangeDetectorRef);

  wallets: Wallet[] = [];
  selectedWallet = '';
  events: CalendarEvent[] = [];

  currentStart = '';
  currentEnd = '';

  loading = false;
  errorMessage = '';

  calendarOptions: CalendarOptions = {
    plugins: [
      dayGridPlugin,
      timeGridPlugin,
      interactionPlugin
    ],
    initialView: 'dayGridMonth',
    locale: 'hu',
    firstDay: 1,
    height: 'auto',

    headerToolbar: {
      left: 'prev,next today',
      center: 'title',
      right: 'dayGridMonth,timeGridWeek,timeGridDay'
    },

    buttonText: {
      today: 'Ma',
      month: 'Hónap',
      week: 'Hét',
      day: 'Nap'
    },

    events: [],

    datesSet: (dateInfo) => {
      this.currentStart = dateInfo.startStr.slice(0, 10);
      this.currentEnd = dateInfo.endStr.slice(0, 10);

      this.loadEvents(this.currentStart, this.currentEnd);
    },

    eventClick: (info) => {
      const event = info.event;
      const props = event.extendedProps;

      if (props['event_type'] === 'transfer') {
        alert(
          `Pénzátvezetés\n\n` +
          `${props['source_wallet_name']} → ${props['target_wallet_name']}\n` +
          `Elküldött összeg: ${props['sent_amount']}`
        );
        return;
      }

      alert(
        `${event.title}\n\n` +
        `Dátum: ${event.startStr}\n` +
        `Összeg: ${props['amount']} ${props['wallet_currency'] ?? ''}\n` +
        `Pénztárca: ${props['wallet_name'] ?? '-'}\n` +
        `Kategória: ${props['category_name'] ?? '-'}`
      );
    }
  };

  ngOnInit(): void {
    this.loadWallets();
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

  loadEvents(start: string, end: string): void {
    this.loading = true;
    this.errorMessage = '';

    let params = new HttpParams()
      .set('start', start)
      .set('end', end);

    if (this.selectedWallet) {
      params = params.set('wallet_id', this.selectedWallet);
    }

    this.http.get<any>(`${API_URL}/calendar`, { params }).subscribe({
      next: response => {
        this.events = response.events ?? [];

        const calendarEvents: EventInput[] = this.events.map(item => {
          if (item.event_type === 'transfer') {
            return {
              id: `transfer-${item.id}-${item.event_date}`,
              title: `Átvezetés: ${item.source_wallet_name} → ${item.target_wallet_name}`,
              start: item.event_date,
              allDay: true,
              backgroundColor: '#3B82F6',
              borderColor: '#3B82F6',
              extendedProps: { ...item }
            };
          }

          const isIncome = item.type === 'income';
          const isPlanned = item.event_type === 'planned';

          let title = '';

          if (isPlanned) {
            title = `Tervezett ${isIncome ? 'bevétel' : 'kiadás'}`;
          } else {
            title = isIncome ? 'Bevétel' : 'Kiadás';
          }

          if (item.note) {
            title += `: ${item.note}`;
          } else if (item.category_name) {
            title += `: ${item.category_name}`;
          }

          title += ` – ${this.formatAmount(
            Number(item.amount),
            item.wallet_currency ?? 'HUF'
          )}`;

          const color = isPlanned
            ? '#F59E0B'
            : isIncome
              ? '#16A34A'
              : '#DC2626';

          return {
            id: `${item.event_type}-${item.id}-${item.event_date}`,
            title,
            start: item.event_date,
            allDay: true,
            backgroundColor: color,
            borderColor: color,
            extendedProps: { ...item }
          };
        });

        this.calendarOptions = {
          ...this.calendarOptions,
          events: calendarEvents
        };

        this.loading = false;
        this.cdr.detectChanges();
      },

      error: error => {
        this.errorMessage =
          error.error?.message ??
          'Nem sikerült betölteni a naptáreseményeket.';

        this.loading = false;
        this.cdr.detectChanges();
      }
    });
  }

  onWalletChange(): void {
    if (this.currentStart && this.currentEnd) {
      this.loadEvents(this.currentStart, this.currentEnd);
    }
  }

  formatAmount(amount: number, currency = 'HUF'): string {
    return new Intl.NumberFormat('hu-HU', {
      style: 'currency',
      currency
    }).format(amount);
  }
}
