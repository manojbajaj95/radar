import { enrichmentProfileFields, type EnrichmentProfileField } from '@boldcap/research';
import { useEffect, useRef, useState } from 'react';
import { RestApiClient, RestApiClientError } from 'twenty-client-sdk/rest';
import { defineFrontComponent } from 'twenty-sdk/define';
import { useSelectedRecordIds } from 'twenty-sdk/front-component';
import { LightButton, MainButton } from 'twenty-ui/components/input';
import { useTheme } from 'twenty-ui/theme';
import { PERSON_ENRICHMENT_PANEL } from '../constants/enrichment-identifiers';

type EnrichmentRow = {
  status: string;
  enrichmentStatus?: 'NOT_ATTEMPTED' | 'ATTEMPTED' | 'ENRICHED';
  pollJobState?: string;
  saveJobState?: string;
  identityStatus?: 'matched' | 'ambiguous' | 'unresolved';
  filledFields?: EnrichmentProfileField[];
  noteId?: string;
  message?: string;
};

const identityLabels = {
  matched: 'Identity matched',
  ambiguous: 'Ambiguous identity',
  unresolved: 'Identity unresolved',
};

const route = '/s/person-enrichment';
const activeStates = new Set(['ACTIVE', 'WAITING', 'DELAYED', 'PRIORITIZED', 'researching', 'saving', 'queued']);

function errorMessage(cause: unknown, fallback: string): string {
  const body = cause instanceof RestApiClientError ? cause.body : null;
  return body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
    ? body.message
    : fallback;
}

function EnrichmentPanel({ personId }: { personId: string }) {
  const theme = useTheme();
  const [row, setRow] = useState<EnrichmentRow | null>(null);
  const [working, setWorking] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const busy = useRef(false);

  const pollFailed = row?.pollJobState === 'FAILED';
  const saveFailed = row?.saveJobState === 'FAILED';
  const pending = !!row && activeStates.has(row.status) && !pollFailed && !saveFailed;
  useEffect(() => {
    let cancelled = false;
    new RestApiClient().post<{ rows: EnrichmentRow[] }>(route, { action: 'status', personIds: [personId] })
      .then(({ rows }) => {
        if (!cancelled) setRow(rows[0] ?? { status: 'unavailable' });
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(errorMessage(cause, 'Could not load enrichment. Try Refresh.'));
      });
    return () => { cancelled = true; };
  }, [personId, refresh]);

  useEffect(() => {
    if (!pending || working || error) return;
    const timer = setTimeout(() => setRefresh((value) => value + 1), 15_000);
    return () => clearTimeout(timer);
  }, [pending, working, error, row]);

  const run = async () => {
    if (busy.current) return;
    busy.current = true;
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const { rows } = await new RestApiClient().post<{ rows: EnrichmentRow[] }>(
        route, { action: 'queue', personIds: [personId] },
      );
      const response = rows[0];
      if (response?.status === 'queued') setRow({ status: 'queued', enrichmentStatus: 'NOT_ATTEMPTED' });
      else if (response?.status === 'missing-identifiers') setNotice('Add a name or a public profile link first.');
      else if (response?.status === 'queue-not-confirmed') setNotice('Queueing could not be confirmed. Refresh to check the job.');
      setRefresh((value) => value + 1);
    } catch (cause) {
      setError(errorMessage(cause, 'Could not complete this action. Refresh to check the latest state.'));
    } finally {
      setWorking(false);
      busy.current = false;
    }
  };

  const canQueue = row?.enrichmentStatus === 'NOT_ATTEMPTED' && !pending;
  return <div style={{
    padding: theme.spacing[4], display: 'grid', gap: theme.spacing[4], color: theme.font.color.primary,
    fontSize: theme.font.size.md, minWidth: 0, overflowWrap: 'anywhere',
  }}>
    <div style={{
      position: 'sticky', top: 0, zIndex: 1, background: theme.background.primary,
      paddingBottom: theme.spacing[2], display: 'flex', flexWrap: 'wrap', gap: theme.spacing[2],
    }}>
      {canQueue && <MainButton loading={working} disabled={working} onClick={() => void run()}>Start enrichment</MainButton>}
      <LightButton disabled={working} onClick={() => { setError(''); setRefresh((value) => value + 1); }}>Refresh</LightButton>
    </div>
    {!row && !error && <div role="status">Loading enrichment…</div>}
    {error && <div role="alert" style={{ color: theme.font.color.danger }}>{error}</div>}
    {notice && <div role="status">{notice}</div>}
    {row?.status === 'unavailable' && <div>This Person is unavailable.</div>}
    {pending && <div role="status">{row.status === 'saving'
      ? 'Saving the Note and eligible profile fields…'
      : 'Research is running. You can close this panel and return later.'}</div>}
    {pollFailed && <div role="alert">The result check failed.</div>}
    {saveFailed && <div role="alert">Research finished, but saving to Twenty could not be confirmed.</div>}
    {row?.message && <div role="status">{row.message}</div>}
    {row?.noteId && <div role="status" style={{ display: 'grid', gap: theme.spacing[2] }}>
      {row.identityStatus && <strong>{identityLabels[row.identityStatus]}</strong>}
      <div>Research saved in this Person’s Notes.</div>
      <div>{row.filledFields?.length
        ? 'Filled ' + row.filledFields.map((field) => enrichmentProfileFields[field]).join(', ') + '.'
        : 'No profile fields were filled.'}</div>
    </div>}
    {row?.status === 'idle' && row.enrichmentStatus === 'ATTEMPTED' &&
      <div>Enrichment was attempted. No result is available.</div>}
    {row?.status === 'idle' && row.enrichmentStatus === 'ENRICHED' && <div>This Person has been enriched.</div>}
  </div>;
}

function EnrichPerson() {
  const ids = useSelectedRecordIds();
  const theme = useTheme();
  if (ids.length !== 1) {
    return <div style={{ padding: theme.spacing[4], color: theme.font.color.primary }}>Open or select one Person to enrich.</div>;
  }
  return <EnrichmentPanel key={ids[0]} personId={ids[0]} />;
}

export default defineFrontComponent({
  universalIdentifier: PERSON_ENRICHMENT_PANEL,
  name: 'Enrich Person',
  description: 'Start research and check which profile fields and notes were saved.',
  component: EnrichPerson,
});
