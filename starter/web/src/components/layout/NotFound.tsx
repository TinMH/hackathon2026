import { AlertTriangle, FileQuestion, Home } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, isRouteErrorResponse, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-lg py-6">
      <Card>
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <FileQuestion className="size-6" />
          </div>
          <CardTitle className="text-2xl tracking-tight">{t('notFound.title')}</CardTitle>
          <CardDescription className="text-base">
            {t('notFound.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-center">
          <Button asChild size="lg" className="w-full gap-2 sm:w-auto">
            <Link to="/">
              <Home className="size-4" />
              {t('notFound.home')}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

export function RouteError() {
  const { t } = useTranslation();
  const error = useRouteError();
  const is404 = isRouteErrorResponse(error) && error.status === 404;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
          <Link to="/" className="font-semibold tracking-tight">
            Bark
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        {is404 ? (
          <NotFound />
        ) : (
          <div className="mx-auto max-w-lg py-6">
            <Card className="border-destructive/40 bg-destructive/5">
              <CardHeader className="items-center text-center">
                <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                  <AlertTriangle className="size-6" />
                </div>
                <CardTitle className="text-2xl tracking-tight">{t('routeError.title')}</CardTitle>
                <CardDescription className="text-base">
                  {t('routeError.description')}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex justify-center">
                <Button asChild size="lg" className="w-full gap-2 sm:w-auto">
                  <Link to="/">
                    <Home className="size-4" />
                    {t('notFound.home')}
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
