
import { Routes } from '@angular/router';

import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { Dashboard } from './pages/dashboard/dashboard';
import { Wallets } from './pages/wallets/wallets';
import { MainLayout } from './layout/main-layout/main-layout';
import { Transactions } from './pages/transactions/transactions';
import { Categories } from './pages/categories/categories';
import { RecurringTransactions } from './pages/recurring-transactions/recurring-transactions';
import { Calendar } from './pages/calendar/calendar';


import { authGuard, guestGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    component: Login,
    canActivate: [guestGuard]
  },
  {
    path: 'register',
    component: Register,
    canActivate: [guestGuard]
  },
  {
    path: '',
    component: MainLayout,
    canActivate: [authGuard],
    children: [
  { path: 'dashboard', component: Dashboard },
  { path: 'wallets', component: Wallets },
  { path: 'transactions', component: Transactions },
  { path: 'categories', component: Categories },
  { path: 'recurring-transactions', component: RecurringTransactions },
  { path: 'calendar', component: Calendar },
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  { path: '**', redirectTo: 'dashboard' }
]
  },
  {
    path: '**',
    redirectTo: 'dashboard'
  }
];
