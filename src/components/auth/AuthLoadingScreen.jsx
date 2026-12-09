/** Waiting state while Firebase restores the current session. */
export default function AuthLoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-surface p-6 text-greenDeep">
      <div
        role="status"
        className="flex items-center gap-3 rounded-[12px] border border-line bg-white px-[22px] py-[18px]"
      >
        <span
          aria-hidden="true"
          className="h-[18px] w-[18px] animate-spin rounded-full border-2 border-[#4e806455] border-t-greenDeep motion-reduce:animate-none"
        />
        <strong>Checking your sign-in…</strong>
      </div>
    </main>
  );
}
