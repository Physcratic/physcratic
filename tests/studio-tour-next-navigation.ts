// next/navigation for tests/studio-tour-harness.tsx, which runs outside Next. The Studio tour only reads the path.
export const usePathname = () => "/dashboard/author";
export const useRouter = () => ({ push: () => {} });
