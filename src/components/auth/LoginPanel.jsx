import LoginForm from "./LoginForm";

/** Credential panel for the farm manager account. */
export default function LoginPanel({
  copy,
  error,
  isSubmitting,
  previewState,
  onUsernamePasswordSignIn,
}) {
  return (
    <section
      className=" login-panel flex min-w-0 flex-col justify-between p-[clamp(24px,_5vw,_66px)] [&_h1]:m-0 [&_h1]:text-white [&_h1]:text-[clamp(29px,_4vw,_40px)] [&_h1]:font-extrabold [&_h1]:leading-tight [&_h1]:tracking-[-.03em] max-[980px]:p-[38px_clamp(22px,_4vw,_42px)] max-[700px]:min-h-[590px] max-[700px]:p-[30px_22px_18px] max-[700px]:[&_h1]:text-[30px]"
      aria-labelledby="welcome"
    >
      <div className="login-panel-inner w-[min(100%,_400px)]  m-auto  flex flex-col justify-between max-[700px]:m-auto ">
        <LoginForm
          copy={copy}
          error={error}
          isSubmitting={isSubmitting}
          onSubmit={onUsernamePasswordSignIn}
          previewState={previewState}
        />
      </div>
    </section>
  );
}
