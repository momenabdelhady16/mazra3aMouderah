import LoginForm from "./LoginForm";

/** Credential panel: welcome heading plus the sign-in / reset form. */
export default function LoginPanel({ onSignIn, onSendPasswordReset }) {
  return (
    <section
      className="flex min-w-0 flex-col justify-center p-[30px_22px_18px] sm:p-[38px_clamp(22px,4vw,42px)] lg:p-[clamp(24px,5vw,66px)]"
      aria-labelledby="welcome"
    >
      <div className="m-auto flex w-[min(100%,400px)] flex-col">
        <h1
          id="welcome"
          className="text-[clamp(28px,3.6vw,36px)] font-extrabold leading-tight tracking-[-0.03em] text-white"
        >
          Welcome back
        </h1>
        <p className="mt-2 text-[14px] text-[#d6e2d6]">
          Sign in to manage the farm inventory.
        </p>
        <LoginForm onSignIn={onSignIn} onSendPasswordReset={onSendPasswordReset} />
      </div>
    </section>
  );
}
