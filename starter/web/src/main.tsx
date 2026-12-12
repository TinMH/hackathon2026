import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import './index.css';
import './i18n';
import { AppShell } from '@/components/layout/AppShell';
import { NotFound, RouteError } from '@/components/layout/NotFound';
import { PageSkeleton } from '@/components/layout/PageSkeleton';

// Định tuyến theo file: pages/foo.tsx -> /foo, pages/index.tsx -> /, pages/a/[id].tsx -> /a/:id
// Mỗi trang lazy-load (tách bundle). Thêm trang = thêm file, KHÔNG sửa file này.
const pages = import.meta.glob<{ default: React.ComponentType }>('./pages/**/*.tsx');

const children = Object.entries(pages).map(([file, load]) => {
  const p = file
    .replace(/^\.\/pages/, '')
    .replace(/\.tsx$/, '')
    .replace(/\/index$/, '')
    .replace(/\[(\w+)\]/g, ':$1');
  const Page = lazy(load);
  return {
    path: p || '/',
    element: (
      <Suspense fallback={<PageSkeleton />}>
        <Page />
      </Suspense>
    ),
  };
});

const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [...children, { path: '*', element: <NotFound /> }],
  },
]);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
