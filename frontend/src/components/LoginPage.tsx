import { useState, type FormEvent } from "react";
import { ArrowRightIcon, BrandEmblem, LockIcon, MailIcon } from "./Icons";

interface LoginPageProps {
  initialEmail: string;
  onBack: () => void;
  onContinue: (email: string) => void;
}

export function LoginPage({ initialEmail, onBack, onContinue }: LoginPageProps) {
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Enter a valid work email address to continue.");
      return;
    }
    onContinue(trimmedEmail);
  }

  return (
    <main className="login-page">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand">
          <BrandEmblem size={34} />
          <div>
            <strong>SalesGenie AI</strong>
            <span>Intelligent sales forecasting</span>
          </div>
        </div>

        <div className="login-intro">
          <div className="login-icon"><LockIcon size={18} /></div>
          <h1 id="login-title">Enter your workspace</h1>
          <p>
            Use your work email to begin. This is a local demo session until
            the authentication backend is connected.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <label className="form-label" htmlFor="operator-email">
            Work email
          </label>
          <div className="login-input-wrap">
            <MailIcon size={16} />
            <input
              id="operator-email"
              type="email"
              className="form-input"
              placeholder="name@company.com"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                setError(null);
              }}
              autoComplete="email"
              autoFocus
            />
          </div>
          {error && <p className="login-error" role="alert">{error}</p>}

          <button type="submit" className="btn btn-primary login-submit">
            Continue to workspace
            <ArrowRightIcon size={16} />
          </button>
        </form>

        <button type="button" className="login-back" onClick={onBack}>
          Back to overview
        </button>
      </section>
    </main>
  );
}
