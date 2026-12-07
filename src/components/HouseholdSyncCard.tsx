import React, { useState } from 'react';
import { Check, Copy, Home, LogOut, UserPlus, Users } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { Modal } from './Modal';

export function HouseholdSyncCard() {
  const {
    household,
    createPartnerHousehold,
    joinPartnerHousehold,
    leavePartnerHousehold,
    notify,
  } = useData();

  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [houseName, setHouseName] = useState('Vår husstand');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      notify(`Invitasjonskoden ${code} er kopiert`, 'success');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      notify('Kunne ikke kopiere koden', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createPartnerHousehold(houseName);
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Kunne ikke opprette husstand', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await joinPartnerHousehold(joinCode);
      setJoinCode('');
      setModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Kunne ikke bli med i husstanden', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (household) {
    return (
      <div
        className="card card-pad row-between"
        style={{
          background: 'linear-gradient(90deg, var(--accent-soft) 0%, var(--surface) 75%)',
          borderColor: 'var(--accent)',
        }}
      >
        <div className="row" style={{ gap: '0.75rem' }}>
          <div className="stat-icon-well pine" style={{ marginBottom: 0 }}>
            <Home size={18} />
          </div>
          <div>
            <div className="row" style={{ gap: '0.45rem' }}>
              <strong>{household.name}</strong>
              <span className="tag ai">Sanntidssynk aktiv</span>
            </div>
            <div className="field-hint" style={{ marginTop: '0.15rem' }}>
              Ukemeny & handleliste deles med:{' '}
              {household.members.map((m) => m.displayName || m.email).join(', ')}
            </div>
          </div>
        </div>

        <div className="row" style={{ gap: '0.45rem' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm tabular"
            onClick={() => handleCopyCode(household.inviteCode)}
            title="Del denne koden med partneren din"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            Kode: <strong>{household.inviteCode}</strong>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={leavePartnerHousehold}
            title="Forlat felles husstand"
          >
            <LogOut size={14} /> Forlat
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="card card-pad row-between">
        <div className="row" style={{ gap: '0.75rem' }}>
          <div className="stat-icon-well amber" style={{ marginBottom: 0 }}>
            <Users size={18} />
          </div>
          <div>
            <strong>Del handleliste & ukemeny med partner?</strong>
            <div className="field-hint">
              Opprett en felles husstand eller skriv inn en invitasjonskode — alt oppdateres live på begge telefoner.
            </div>
          </div>
        </div>

        <div className="row" style={{ gap: '0.45rem' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setMode('create');
              setModalOpen(true);
            }}
          >
            <Home size={14} /> Opprett husstand
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setMode('join');
              setModalOpen(true);
            }}
          >
            <UserPlus size={14} /> Bli med med kode
          </button>
        </div>
      </div>

      <Modal
        open={modalOpen}
        title={mode === 'create' ? 'Opprett felles husstand' : 'Bli med i partnerens husstand'}
        onClose={() => setModalOpen(false)}
      >
        {mode === 'create' ? (
          <form onSubmit={handleCreate} className="stack">
            <p className="field-hint" style={{ margin: 0 }}>
              Din nåværende ukemeny og handleliste kopieres inn i husstanden, og du får en 6-tegns kode som partneren din skriver inn i sin Kokebok.
            </p>
            <div className="field">
              <label htmlFor="hh-name">Navn på husstanden</label>
              <input
                id="hh-name"
                className="input"
                value={houseName}
                onChange={(e) => setHouseName(e.target.value)}
                placeholder="F.eks. Familien Thorsen"
                required
              />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Avbryt
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Oppretter...' : 'Opprett & lag kode'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleJoin} className="stack">
            <p className="field-hint" style={{ margin: 0 }}>
              Skriv inn den 6-tegns invitasjonskoden fra partneren din for å synkronisere ukemeny og handleliste i sanntid.
            </p>
            <div className="field">
              <label htmlFor="hh-code">Invitasjonskode</label>
              <input
                id="hh-code"
                className="input tabular"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="F.eks. K7M2P9"
                maxLength={8}
                required
                style={{ letterSpacing: '0.16em', fontWeight: 700, fontSize: '1.1rem' }}
              />
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                Avbryt
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy || joinCode.trim().length < 4}>
                {busy ? 'Kobler til...' : 'Koble til husstand'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
