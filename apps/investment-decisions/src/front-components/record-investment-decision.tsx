import { defineFrontComponent, PageLayoutType, STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as STANDARD } from 'twenty-sdk/define';
import { RECORD_FORM } from '../constants/decision-identifiers';
import { useEffect, useRef, useState } from 'react';
import { RestApiClient, RestApiClientError } from 'twenty-client-sdk/rest';
import { enqueueSnackbar, useSelectedObjectMetadata, useSelectedRecordIds } from 'twenty-sdk/front-component';
import { MainButton, LightButton } from 'twenty-ui/components/input';
import { Textarea } from 'twenty-ui/primitives/input';
import { useTheme } from 'twenty-ui/theme';
import { DECISIONS, PERSON_DECISIONS, PERSON_STATUSES, PERSON_DECISION_STATUS, STAGES, type Deal, type PersonForDecision, type DecisionKind, type PersonDecisionKind, type InvestmentDecision } from '@boldcap/domain';
import { graphql } from '../adapters/twenty-decisions';

type HistoryItem = InvestmentDecision & {
  decidedBy: { name: { firstName: string; lastName: string } } | null;
  deal: { name: string } | null;
};
type HistoryConnection = {
  edges: { node: HistoryItem }[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
};
type Subject = { type: 'person'; record: PersonForDecision } | { type: 'deal'; record: Deal };
type PersonRecord = Omit<PersonForDecision, 'name'> & { name: { firstName: string; lastName: string } };
type Context = { record: PersonRecord | Deal | null; investmentDecisions: HistoryConnection };
const labelForStage = (stage: string | null) => STAGES.find(item => item.value === stage)?.label ?? stage ?? '';
const labelForStatus = (status: string | null) => PERSON_STATUSES.find(item => item.value === status)?.label ?? status ?? '';
const HISTORY_FIELDS = `edges { node { id name decision rationale fromStage toStage fromPersonStatus toPersonStatus decidedAt status dealId personId decidedBy { name { firstName lastName } } deal { name } } } pageInfo { hasNextPage endCursor }`;

// Opaque-origin workers expose getRandomValues but may not expose randomUUID.
function createSubmissionId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const RecordInvestmentDecision = () => {
  const theme = useTheme();
  const object = useSelectedObjectMetadata();
  const recordIds = useSelectedRecordIds();
  const recordId = recordIds.length === 1 ? recordIds[0] : null;
  const subjectType = object?.nameSingular === 'person' ? 'person' : object?.nameSingular === 'opportunity' ? 'deal' : null;
  const isPerson = subjectType === 'person';
  const choices = isPerson ? PERSON_DECISIONS : DECISIONS;
  const [subject, setSubject] = useState<Subject | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [pageInfo, setPageInfo] = useState<HistoryConnection['pageInfo']>({ hasNextPage: false, endCursor: null });
  const [decision, setDecision] = useState<DecisionKind>('MEET');
  const [rationale, setRationale] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const requestId = useRef<string | null>(null);
  const busy = useRef(false);
  const historyVersion = useRef(0);

  useEffect(() => {
    let active = true;
    historyVersion.current += 1;
    setSubject(null);
    setHistory([]);
    setPageInfo({ hasNextPage: false, endCursor: null });
    setLoadingMore(false);
    setError('');
    setLoading(true);
    if (!recordId || !subjectType) { setLoading(false); return; }
    const recordQuery = subjectType === 'person'
      ? 'record: person(filter: { id: { eq: $id } }) { id name { firstName lastName } investmentStatus updatedAt currentInvestmentDecisionId companyId }'
      : 'record: opportunity(filter: { id: { eq: $id } }) { id name stage updatedAt currentInvestmentDecisionId companyId pointOfContactId }';
    const subjectField = subjectType === 'person' ? 'personId' : 'dealId';
    graphql<Context>(new RestApiClient(),
      `query DecisionContext($id: UUID!) {
        ${recordQuery}
        investmentDecisions(first: 20, filter: { ${subjectField}: { eq: $id } }, orderBy: [{ decidedAt: DescNullsLast }]) { ${HISTORY_FIELDS} }
      }`, { id: recordId })
      .then(result => {
        if (!active) return;
        if (result.record) {
          if (subjectType === 'person') {
            const person = result.record as PersonRecord;
            setSubject({ type: 'person', record: { ...person, name: `${person.name.firstName} ${person.name.lastName}`.trim() } });
          } else setSubject({ type: 'deal', record: result.record as Deal });
        }
        setHistory(result.investmentDecisions.edges.map(edge => edge.node));
        setPageInfo(result.investmentDecisions.pageInfo);
      })
      .catch(() => { if (active) setError('Could not load this record and its decisions. Try Refresh.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [recordId, subjectType, refresh]);

  useEffect(() => { setRationale(''); setDecision('MEET'); requestId.current = null; }, [recordId, subjectType]);

  const save = async () => {
    if (busy.current || !subject) return;
    if (!rationale.trim()) { setError('Explain why you are making this decision.'); return; }
    busy.current = true;
    setSaving(true);
    setError('');
    const target = subject.type === 'person'
      ? { subjectType: 'person', personId: subject.record.id, expectedPersonStatus: subject.record.investmentStatus }
      : { subjectType: 'deal', dealId: subject.record.id, expectedStage: subject.record.stage };
    try {
      requestId.current ??= createSubmissionId();
      await new RestApiClient().post('/s/investment-decisions/record', { requestId: requestId.current, decision, rationale, ...target });
      setRationale('');
      requestId.current = null;
      setRefresh(value => value + 1);
      enqueueSnackbar({ message: 'Investment decision recorded.', variant: 'success' });
    } catch (cause) {
      const body = cause instanceof RestApiClientError ? cause.body : null;
      setError(body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
        ? body.message : 'Could not complete the decision. Refresh to check its status, or retry the same submission.');
    } finally { busy.current = false; setSaving(false); }
  };

  const loadMore = async () => {
    if (!recordId || !subjectType || !pageInfo.endCursor || loadingMore) return;
    const version = historyVersion.current;
    setLoadingMore(true);
    const subjectField = subjectType === 'person' ? 'personId' : 'dealId';
    try {
      const result = await graphql<{ investmentDecisions: HistoryConnection }>(new RestApiClient(),
        `query MoreDecisions($id: UUID!, $after: String) { investmentDecisions(first: 20, after: $after, filter: { ${subjectField}: { eq: $id } }, orderBy: [{ decidedAt: DescNullsLast }]) { ${HISTORY_FIELDS} } }`,
        { id: recordId, after: pageInfo.endCursor });
      if (version !== historyVersion.current) return;
      setHistory(items => {
        const ids = new Set(items.map(item => item.id));
        return [...items, ...result.investmentDecisions.edges.map(edge => edge.node).filter(item => !ids.has(item.id))];
      });
      setPageInfo(result.investmentDecisions.pageInfo);
    } catch { if (version === historyVersion.current) setError('Could not load more decisions. Try again.'); }
    finally { if (version === historyVersion.current) setLoadingMore(false); }
  };

  const personDestination = PERSON_DECISION_STATUS[decision as PersonDecisionKind];
  const dealDestination = DECISIONS.find(item => item.value === decision)?.stage ?? (subject?.type === 'deal' ? subject.record.stage : null);
  return (
    <div style={{ padding: theme.spacing[4], display: 'flex', flexDirection: 'column', gap: theme.spacing[4], color: theme.font.color.primary, fontSize: theme.font.size.md, minWidth: 0 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: theme.font.size.lg }}>Record investment decision</h2>
        <p style={{ color: theme.font.color.secondary, marginBottom: 0 }}>{isPerson ? 'Record why we chose to meet, watch, or pass. A company or deal is optional.' : 'Capture why we chose to meet, progress, invest, pass, or watch.'}</p>
      </div>
      {(!recordId || !subjectType) && <p>{isPerson ? 'Open one Person, or select one person, to record a decision.' : 'Open one Person or deal, or select one record, to record a decision.'}</p>}
      {loading && <p role="status">Loading the record and decision history…</p>}
      {error && <p role="alert" style={{ color: theme.font.color.danger, overflowWrap: 'anywhere' }}>{error}</p>}
      {subject && !loading && <>
        <div style={{ background: theme.background.secondary, padding: theme.spacing[3], borderRadius: theme.border.radius.sm, overflowWrap: 'anywhere' }}>
          <strong>{subject.record.name || (isPerson ? 'Unnamed person' : 'Untitled deal')}</strong>
          <div style={{ marginTop: theme.spacing[2], color: theme.font.color.secondary }}>
            {subject.type === 'person' ? `Current status: ${labelForStatus(subject.record.investmentStatus)}` : `Current stage: ${labelForStage(subject.record.stage)}`}
          </div>
        </div>
        <div>
          <label id="decision-kind-label" style={{ display: 'block', marginBottom: theme.spacing[2] }}>Decision *</label>
          {/* Select's item handlers require nativeEvent, absent in Twenty 2.59's Remote DOM events. */}
          <div role="group" aria-labelledby="decision-kind-label" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: theme.spacing[2] }}>
            {choices.map(item => <LightButton key={item.value} type="button" disabled={saving}
              aria-pressed={decision === item.value} variant={decision === item.value ? 'soft' : 'outline'}
              color={decision === item.value ? 'accent' : 'neutral'}
              onClick={() => { setDecision(item.value); requestId.current = null; }}>{item.label}</LightButton>)}
          </div>
        </div>
        <div>
          <label htmlFor="decision-rationale" style={{ display: 'block', marginBottom: theme.spacing[2] }}>Why this decision? *</label>
          <Textarea id="decision-rationale" value={rationale} onValueChange={value => { setRationale(value); requestId.current = null; }}
            disabled={saving} required rows={5} maxLength={10000} style={{ width: '100%', boxSizing: 'border-box' }}
            placeholder={decision === 'MEET' ? 'Why should we meet this founder? What do we want to validate?' : 'Explain the evidence, concerns, or conditions behind this decision.'} />
        </div>
        <p style={{ margin: 0, color: theme.font.color.secondary }}>
          {isPerson ? `Saving sets the Person status to ${labelForStatus(personDestination)}.` : decision === 'WATCH' ? 'Watch keeps the current deal stage.' : `Saving moves the deal to ${labelForStage(dealDestination)}.`} Your name and the decision time are recorded automatically.
        </p>
        <MainButton onClick={save} disabled={saving || !rationale.trim()} loading={saving} fullWidth>Record decision</MainButton>
      </>}
      {!loading && recordId && !subject && !error && <p>This record is unavailable. Check your access or select another record.</p>}
      {recordId && <LightButton onClick={() => { requestId.current = null; setRationale(''); setRefresh(value => value + 1); }} disabled={saving || loading}>Refresh</LightButton>}
      {subject && <div style={{ borderTop: `1px solid ${theme.border.color.medium}`, paddingTop: theme.spacing[4] }}>
        <h3 style={{ marginTop: 0, fontSize: theme.font.size.md }}>Decision history</h3>
        {history.length === 0 && <p style={{ color: theme.font.color.secondary }}>No decisions recorded yet.</p>}
        {history.map(item => <div key={item.id} style={{ marginBottom: theme.spacing[4], paddingBottom: theme.spacing[3], borderBottom: `1px solid ${theme.border.color.light}`, overflowWrap: 'anywhere' }}>
          <strong>{DECISIONS.find(option => option.value === item.decision)?.label ?? item.decision}</strong>
          <p style={{ whiteSpace: 'pre-wrap', margin: `${theme.spacing[2]} 0` }}>{item.rationale}</p>
          <div style={{ color: theme.font.color.secondary, fontSize: theme.font.size.sm }}>
            {item.decidedBy ? `${item.decidedBy.name.firstName} ${item.decidedBy.name.lastName}`.trim() : 'Workspace member'} · {new Date(item.decidedAt).toLocaleString()}
          </div>
          <div style={{ color: theme.font.color.secondary, fontSize: theme.font.size.sm }}>
            {item.fromPersonStatus && item.toPersonStatus ? `${labelForStatus(item.fromPersonStatus)} → ${labelForStatus(item.toPersonStatus)}` : `${labelForStage(item.fromStage)} → ${labelForStage(item.toStage)}`}
            {item.status === 'PENDING' ? ' · Status update pending' : ''}
          </div>
          {isPerson && item.deal && <div style={{ color: theme.font.color.secondary, fontSize: theme.font.size.sm }}>Deal: {item.deal.name}</div>}
        </div>)}
        {pageInfo.hasNextPage && <LightButton onClick={loadMore} disabled={loadingMore || saving}>{loadingMore ? 'Loading…' : 'Load more decisions'}</LightButton>}
      </div>}
    </div>
  );
};

export default defineFrontComponent({
  universalIdentifier: RECORD_FORM,
  name: 'Investment decision form',
  description: 'Required rationale, attributed decisions, and Person or deal decision history.',
  component: RecordInvestmentDecision,
  widgetAvailability: { pageLayoutType: PageLayoutType.RECORD_PAGE, objectUniversalIdentifiers: [STANDARD.person.universalIdentifier, STANDARD.opportunity.universalIdentifier] },
});
