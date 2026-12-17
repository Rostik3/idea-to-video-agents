/** Library and tooling pages: one centered column, like Home. */
export default function PagesLayout({ children }: LayoutProps<'/'>) {
  return <main className="mx-auto flex max-w-[1280px] flex-col gap-8 px-7 pt-9 pb-16">{children}</main>;
}
