import Button from "../ui/Button";

/** Primary sign-in submit action with an inline spinner while Firebase responds. */
export default function AuthSubmitButton({ isSubmitting = false }) {
  return (
    <Button
      type="submit"
      size="lg"
      isLoading={isSubmitting}
      className="mt-[18px] w-full"
      style={{ minHeight: 46 }}
    >
      {isSubmitting ? "Signing in…" : "Sign in"}
    </Button>
  );
}
