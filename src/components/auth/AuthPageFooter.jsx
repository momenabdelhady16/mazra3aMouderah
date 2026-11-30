/** Closing line below the sign-in workspace. */
export default function AuthPageFooter({
  copy
}) {
  return <footer className="auth-footer flex justify-between gap-[15px] pt-[13px] text-[#e0e9df] text-[10px] max-[700px]:flex-col max-[700px]:gap-0.5 max-[700px]:pt-2.5 max-[700px]:text-center"><span>{copy.copyright}</span><span>{copy.footerLine}</span></footer>;
}
