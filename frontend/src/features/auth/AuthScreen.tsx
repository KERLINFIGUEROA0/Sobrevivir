import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Tabs } from '@heroui/react';
import { Lock, Mail, User as UserIcon } from 'lucide-react';
import { ApiError } from '../../shared/api/client';
import { useAuth } from './auth-context';

export function AuthScreen() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(name, email, password);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('No se pudo conectar con el servidor');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-1 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Finanzas personales · COP
          </p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            SiSobrevivire
          </h1>
          <p className="text-sm text-slate-600">
            Organiza tu salario entre pagos fijos, almuerzos, ahorros y saldo
            libre.
          </p>
        </div>

        <Card className="ledger-card rounded-2xl p-6">
          <Card.Header className="p-0 pb-4">
            <Tabs
              selectedKey={mode}
              onSelectionChange={(key) => {
                setMode(key as 'login' | 'register');
                setError(null);
              }}
              variant="secondary"
              className="w-full"
            >
              <Tabs.ListContainer className="w-full rounded-xl bg-stone-100 p-1">
                <Tabs.List
                  aria-label="Modo de acceso"
                  className="grid w-full grid-cols-2"
                >
                  <Tabs.Tab
                    id="login"
                    className="w-full justify-center text-sm font-medium text-slate-700"
                  >
                    Iniciar sesión
                    <Tabs.Indicator />
                  </Tabs.Tab>
                  <Tabs.Tab
                    id="register"
                    className="w-full justify-center text-sm font-medium text-slate-700"
                  >
                    Crear cuenta
                    <Tabs.Indicator />
                  </Tabs.Tab>
                </Tabs.List>
              </Tabs.ListContainer>
            </Tabs>
          </Card.Header>

          <Card.Content className="p-0">
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    Nombre
                  </span>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      id="auth-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      required
                      minLength={2}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Tu nombre"
                      className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                    />
                  </div>
                </label>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Correo electrónico
                </span>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Contraseña
                </span>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    id="auth-password"
                    name="password"
                    type="password"
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    required
                    minLength={mode === 'register' ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 8 caracteres"
                    className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none"
                  />
                </div>
              </label>

              {error && (
                <Alert status="danger" className="rounded-xl">
                  <Alert.Indicator />
                  <Alert.Content>
                    <Alert.Description>{error}</Alert.Description>
                  </Alert.Content>
                </Alert>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isDisabled={submitting}
                className="font-semibold"
              >
                {submitting
                  ? 'Procesando...'
                  : mode === 'login'
                    ? 'Entrar'
                    : 'Crear cuenta'}
              </Button>
            </form>
          </Card.Content>
        </Card>
      </div>
    </div>
  );
}
