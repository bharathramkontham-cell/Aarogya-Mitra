import { useEffect, useMemo, useState } from 'react';
import { Badge, Card, EmptyState, Field, inputClass, Spinner, StateMessage } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import type { ProviderDemo } from '../lib/types';

export function ProvidersPage() {
  const { backend } = useAuth();
  const [providers, setProviders] = useState<ProviderDemo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [city, setCity] = useState('all');

  useEffect(() => {
    let active = true;
    backend.listProvidersDemo()
      .then((items) => {
        if (active) setProviders(items);
      })
      .catch((reason: unknown) => {
        if (active) setError(String(reason));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backend]);

  const cities = useMemo(() => [...new Set(providers.map((provider) => provider.city))].sort(), [providers]);
  const filteredProviders = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return providers.filter((provider) => {
      const matchesQuery =
        !normalizedQuery ||
        [provider.name, provider.address, provider.city, provider.type].some((value) =>
          value.toLowerCase().includes(normalizedQuery),
        );
      return matchesQuery && (type === 'all' || provider.type === type) && (city === 'all' || provider.city === city);
    });
  }, [providers, query, type, city]);

  return (
    <div className="page-wrap">
      <header className="border-b border-slate-200 bg-white/80 py-5 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div>
            <p className="text-sm font-semibold text-teal-700">Local directory</p>
            <h1 className="text-2xl font-bold text-slate-900">Healthcare providers</h1>
          </div>
          <Badge tone="amber">Demonstration data · not verified</Badge>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <p className="max-w-3xl text-sm leading-6 text-slate-600">
          These fictional sample listings are for exploring the app only. Confirm provider details independently before contacting a clinic or pharmacy.
        </p>
        <Card className="grid gap-4 p-5 sm:grid-cols-3">
          <Field label="Search" htmlFor="provider-search">
            <input id="provider-search" className={inputClass} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, city, or address" />
          </Field>
          <Field label="Provider type" htmlFor="provider-type">
            <select id="provider-type" className={inputClass} value={type} onChange={(event) => setType(event.target.value)}>
              <option value="all">All types</option>
              <option value="pharmacy">Pharmacy</option>
              <option value="clinic">Clinic</option>
              <option value="provider">Provider</option>
            </select>
          </Field>
          <Field label="City" htmlFor="provider-city">
            <select id="provider-city" className={inputClass} value={city} onChange={(event) => setCity(event.target.value)}>
              <option value="all">All cities</option>
              {cities.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </Field>
        </Card>

        {error && <StateMessage kind="error" title="Could not load providers">{error}</StateMessage>}
        {loading ? (
          <div className="flex justify-center py-10"><Spinner label="Loading sample directory" /></div>
        ) : filteredProviders.length === 0 ? (
          <EmptyState title="No providers match" description="Try changing your search or filters." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredProviders.map((provider) => (
              <Card key={provider.id} className="p-5 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-slate-900">{provider.name}</h2>
                    <p className="mt-1 text-sm text-slate-600">{provider.address}, {provider.city}</p>
                  </div>
                  <Badge tone="teal">{provider.type}</Badge>
                </div>
                <div className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-sm text-slate-600">
                  <p>{provider.hours}</p>
                  <p>{provider.phone}</p>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
