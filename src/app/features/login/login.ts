import { Component, inject, input, signal } from '@angular/core';
import { FormField, FormRoot, email, form, required } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { Icon } from '../../shared/icon';
import { LangToggle } from '../../shared/lang-toggle';
import { Logo } from '../../shared/logo';

@Component({
  selector: 'app-login',
  imports: [FormField, FormRoot, Icon, LangToggle, Logo],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly reason = input<string>();

  private readonly credentials = signal({ email: '', password: '' });

  protected readonly form = form(
    this.credentials,
    (path) => {
      required(path.email, { message: 'Email is required.' });
      email(path.email, { message: 'Enter a valid email address.' });
      required(path.password, { message: 'Password is required.' });
    },
    { submission: { action: () => this.login() } },
  );

  protected readonly showPassword = signal(false);
  protected readonly error = signal<string | null>(null);

  // only runs when the form is valid
  private async login(): Promise<void> {
    this.error.set(null);
    const { email, password } = this.credentials();
    try {
      await firstValueFrom(this.auth.login(email.trim(), password));
    } catch (e) {
      this.error.set((e as Error).message);
      this.form.password().reset('');
      return;
    }
    await this.router.navigateByUrl('/dashboard');
  }

  protected invalid(name: 'email' | 'password'): boolean {
    const field = this.form[name]();
    return field.invalid() && (field.touched() || field.dirty());
  }
}
