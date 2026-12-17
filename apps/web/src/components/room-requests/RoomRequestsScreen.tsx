'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { staffRoomRequestsCopy } from '@knazawy/i18n';
import {
  ROOM_REQUEST_STATUS_LABELS,
  canDecideRoomRequest,
  canManageRoomStays,
  checkOutTimeError,
  formatDisplayDate,
  guestCountsError,
  formatRiyadhDateTime,
  roomRequestProgress,
  roomRequestStatusTone,
  roomStayWindowError,
  roomsToCheckIn,
  todayInRiyadh,
  type CheckInRoomInput,
  type FreeRoomRecord,
  type RoomAvailabilityRecord,
  type RoomRequestRecord,
} from '@knazawy/shared';
import {
  ConfirmDialog,
  FormDialog,
  KaramLoader,
  Pagination,
  ProgressSteps,
  RequestFilters,
  StatusTabs,
  usePage,
  useRequestFilters,
} from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCopy, useCommon, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';

type Queue = 'waiting' | 'accepted' | 'closed' | 'all';

const QUEUE_STATUSES: Record<Exclude<Queue, 'all'>, readonly RoomRequestRecord['status'][]> = {
  waiting: ['SUBMITTED'],
  accepted: ['ACCEPTED'],
  closed: ['REJECTED', 'CANCELLED'],
};

/** What is typed for one room being checked in. Numbers stay text until the form is sent. */
interface GuestInput {
  male: string;
  female: string;
  children: string;
  time: string;
}

export function RoomRequestsScreen() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [requests, setRequests] = useState<RoomRequestRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [freeRooms, setFreeRooms] = useState<FreeRoomRecord[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [guestInputs, setGuestInputs] = useState<Record<string, GuestInput>>({});
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const t = useCopy(staffRoomRequestsCopy);
  const common = useCommon();
  const label = useLabel();
  const [detailOpen, setDetailOpen] = useState(false);
  const [availability, setAvailability] = useState<RoomAvailabilityRecord | null>(null);
  const [availabilityError, setAvailabilityError] = useState('');
  const [queue, setQueue] = useState<Queue | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [confirmAccept, setConfirmAccept] = useState(false);

  const counts = useMemo(() => {
    const out = { waiting: 0, accepted: 0, closed: 0, all: requests.length };
    for (const row of requests) {
      for (const [key, statuses] of Object.entries(QUEUE_STATUSES)) {
        if (statuses.includes(row.status)) out[key as Exclude<Queue, 'all'>] += 1;
      }
    }
    return out;
  }, [requests]);
  const activeQueue: Queue = queue ?? (counts.waiting > 0 ? 'waiting' : 'all');
  const queueRows = useMemo(() => {
    const rows =
      activeQueue === 'all'
        ? [...requests]
        : requests.filter((row) => QUEUE_STATUSES[activeQueue].includes(row.status));
    return rows.sort((left, right) =>
      activeQueue === 'waiting'
        ? left.checkIn.localeCompare(right.checkIn)
        : right.checkIn.localeCompare(left.checkIn),
    );
  }, [requests, activeQueue]);

  const filters = useRequestFilters(queueRows, requestSearchText);
  const page = usePage(filters.shown, 10);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void api
      .listRoomRequests()
      .then((rows) => {
        setRequests(rows);
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  const selectedStatus = requests.find((row) => row.id === selectedId)?.status ?? null;
  // A sent stay shows whether its rooms are free before anyone decides, like the stock check
  // on airline orders. It is the same count the server uses when the stay is accepted.
  useEffect(() => {
    setAvailability(null);
    setAvailabilityError('');
    if (!selectedId || selectedStatus !== 'SUBMITTED') return;
    let current = true;
    api
      .roomRequestAvailability(selectedId)
      .then((record) => {
        if (current) setAvailability(record);
      })
      .catch((caught: unknown) => {
        if (current) setAvailabilityError(explainApiError(caught, setUser));
      });
    return () => {
      current = false;
    };
  }, [selectedId, selectedStatus]);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInSuffix}
      </p>
    );
  }

  const canDecide = canDecideRoomRequest(user.role);
  const canStay = canManageRoomStays(user.role);
  const selected = requests.find((row) => row.id === selectedId) ?? null;
  const windowHint =
    selected && roomStayWindowError(todayInRiyadh(), selected.checkIn, selected.checkOut)
      ? todayInRiyadh() < selected.checkIn
        ? t.checkInOpensLater
        : t.stayEnded
      : null;

  // Rooms can be set aside any time until the stay ends; guests can only move in during the stay.
  const stayEnded = selected !== null && todayInRiyadh() >= selected.checkOut;

  function loadFreeRooms(record: RoomRequestRecord | undefined, session: SessionUser): void {
    setFreeRooms([]);
    setPicked([]);
    setGuestInputs({});
    if (!record || record.status !== 'ACCEPTED' || !canManageRoomStays(session.role)) return;
    if (todayInRiyadh() >= record.checkOut) return;
    api
      .freeRoomsForRequest(record.id)
      .then((rows) => setFreeRooms(rows))
      .catch(() => setFreeRooms([]));
  }

  function replace(record: RoomRequestRecord): void {
    setRequests((current) => current.map((row) => (row.id === record.id ? record : row)));
  }

  async function decide(action: 'accept' | 'reject'): Promise<void> {
    if (!selected) return;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const record =
        action === 'accept'
          ? await api.acceptRoomRequest(selected.id)
          : await api.rejectRoomRequest(selected.id, reason.trim());
      replace(record);
      setReason('');
      setRejecting(false);
      setConfirmAccept(false);
      setSaved(fill(action === 'accept' ? t.isAccepted : t.isRejected, { number: record.number }));
      if (user) loadFreeRooms(record, user);
    } catch (caught: unknown) {
      setConfirmAccept(false);
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  async function checkIn(): Promise<void> {
    if (!selected || picked.length === 0) return;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const rooms: CheckInRoomInput[] = picked.map((roomId) => {
        const input = guestInputOf(roomId);
        return {
          hotelRoomId: roomId,
          male: Number(input.male) || 0,
          female: Number(input.female) || 0,
          children: Number(input.children) || 0,
          checkOutTime: input.time,
        };
      });
      const record = await api.checkInRoomRequest(selected.id, rooms);
      replace(record);
      setSaved(
        fill(picked.length === 1 ? t.guestCheckedIn : t.guestsCheckedIn, { count: picked.length }),
      );
      if (user) loadFreeRooms(record, user);
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  async function setAside(): Promise<void> {
    if (!selected) return;
    const ids = picked.filter((id) => !freeRooms.find((room) => room.id === id)?.reserved);
    if (ids.length === 0) return;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const record = await api.reserveRooms(selected.id, ids);
      replace(record);
      setSaved(
        fill(ids.length === 1 ? t.roomsSetAside : t.roomsSetAsidePlural, { count: ids.length }),
      );
      if (user) loadFreeRooms(record, user);
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  async function release(reservationId: string): Promise<void> {
    if (!selected) return;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const record = await api.releaseRoom(selected.id, reservationId);
      replace(record);
      setSaved(t.roomReleased);
      if (user) loadFreeRooms(record, user);
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  function guestInputOf(roomId: string): GuestInput {
    return guestInputs[roomId] ?? { male: '0', female: '0', children: '0', time: '12:00' };
  }

  function changeGuests(roomId: string, patch: Partial<GuestInput>): void {
    setGuestInputs((current) => ({
      ...current,
      [roomId]: { ...(current[roomId] ?? guestInputOf(roomId)), ...patch },
    }));
  }

  /** The first thing wrong with the guests entered for the picked rooms, or null. */
  function guestProblem(): string | null {
    for (const roomId of picked) {
      const room = freeRooms.find((row) => row.id === roomId);
      if (!room) continue;
      const input = guestInputOf(roomId);
      const problem =
        guestCountsError(
          {
            male: Number(input.male) || 0,
            female: Number(input.female) || 0,
            children: Number(input.children) || 0,
          },
          room.capacity,
        ) ?? checkOutTimeError(input.time);
      if (problem) return `${room.name}: ${problem}`;
    }
    return null;
  }

  async function checkOut(stayId: string): Promise<void> {
    if (!selected) return;
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const record = await api.checkOutRoomStay(selected.id, stayId);
      replace(record);
      setSaved(t.roomCheckedOut);
      if (user) loadFreeRooms(record, user);
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  function openRow(row: RoomRequestRecord): void {
    setSelectedId(row.id);
    setReason('');
    setRejecting(false);
    setConfirmAccept(false);
    setSaved('');
    setError('');
    loadFreeRooms(row, user!);
    setDetailOpen(true);
  }

  function togglePick(roomId: string): void {
    setPicked((current) =>
      current.includes(roomId) ? current.filter((id) => id !== roomId) : [...current, roomId],
    );
  }

  const stillToCheckIn = selected
    ? selected.lines.reduce((sum, line) => sum + roomsToCheckIn(line.rooms, line.checkedIn), 0)
    : 0;

  return (
    <section className="kz-stack">
      <div className="kz-page-head">
        <h1>{common.menuRoomRequests}</h1>
        <p>{t.intro}</p>
      </div>
      <div className="kz-panel kz-table-wrap kz-stack">
        <StatusTabs
          tabs={[
            { key: 'waiting', label: t.tabWaiting, count: counts.waiting, tone: 'attention' },
            { key: 'accepted', label: t.tabAccepted, count: counts.accepted },
            { key: 'closed', label: t.tabClosed, count: counts.closed },
            { key: 'all', label: t.tabAll, count: counts.all },
          ]}
          active={activeQueue}
          label={t.queueLabel}
          onChange={(key) => {
            setQueue(key as Queue);
            filters.clear();
            page.setPage(1);
          }}
        />
        <RequestFilters
          filters={filters}
          copy={t}
          statusLabel={(status) =>
            label(ROOM_REQUEST_STATUS_LABELS[status as keyof typeof ROOM_REQUEST_STATUS_LABELS])
          }
          onChange={() => page.setPage(1)}
        />
        {queueRows.length > 0 && filters.shown.length === 0 ? (
          <p className="kz-empty">{t.noMatches}</p>
        ) : null}
        {queueRows.length === 0 ? (
          <p className="kz-empty">{activeQueue === 'waiting' ? t.nothingWaiting : t.noRequests}</p>
        ) : (
          <table className="kz-table">
            <thead>
              <tr>
                <th>{t.number}</th>
                <th>{t.airline}</th>
                <th>{t.checkInDate}</th>
                <th>{t.checkOutDate}</th>
                <th>{t.roomsColumn}</th>
                <th>{t.status}</th>
                <th className="kz-row-action">{t.action}</th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr
                  key={row.id}
                  className="kz-row-clickable"
                  aria-selected={row.id === selectedId}
                  onClick={() => openRow(row)}
                >
                  <td>
                    <strong>{row.number}</strong>
                  </td>
                  <td>{row.airlineName}</td>
                  <td>{formatDisplayDate(row.checkIn)}</td>
                  <td>{formatDisplayDate(row.checkOut)}</td>
                  <td>{row.lines.reduce((sum, line) => sum + line.rooms, 0)}</td>
                  <td>
                    <span className="kz-status" data-tone={roomRequestStatusTone(row.status)}>
                      {label(ROOM_REQUEST_STATUS_LABELS[row.status])}
                    </span>
                  </td>
                  <td className="kz-row-action">
                    <button
                      type="button"
                      className={
                        row.status === 'SUBMITTED' && canDecide ? 'kz-button' : 'kz-button-quiet'
                      }
                      onClick={(event) => {
                        event.stopPropagation();
                        openRow(row);
                      }}
                    >
                      {row.status === 'SUBMITTED' && canDecide ? t.reviewDecide : t.review}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pagination
          page={page.page}
          pageCount={page.pageCount}
          total={page.total}
          from={page.from}
          to={page.to}
          onPage={page.setPage}
          labels={common}
        />
        {error && !detailOpen ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <FormDialog
        buttonLabel={selected?.number ?? ''}
        title={selected ? `${selected.number} · ${selected.airlineName}` : ''}
        showTrigger={false}
        isOpen={detailOpen && selected !== null}
        onOpenChange={(open) => {
          if (!open) setDetailOpen(false);
        }}
      >
        {() => (
          <div className="kz-order">
            {selected ? (
              <>
                <div className="kz-order-head">
                  <span className="kz-status" data-tone={roomRequestStatusTone(selected.status)}>
                    {label(ROOM_REQUEST_STATUS_LABELS[selected.status])}
                  </span>
                  <strong className="kz-order-airline">{selected.airlineName}</strong>
                </div>

                <ProgressSteps
                  label={t.status}
                  steps={roomRequestProgress(selected.status, selected.stays.length > 0).map(
                    (step) => ({ ...step, label: label(step.label) }),
                  )}
                />

                <dl className="kz-order-facts">
                  <div>
                    <dt>{t.factStay}</dt>
                    <dd>
                      {formatDisplayDate(selected.checkIn)} → {formatDisplayDate(selected.checkOut)}
                    </dd>
                  </div>
                  <div>
                    <dt>{t.factNights}</dt>
                    <dd>{selected.nights}</dd>
                  </div>
                  <div>
                    <dt>{t.roomsColumn}</dt>
                    <dd>{selected.lines.reduce((sum, line) => sum + line.rooms, 0)}</dd>
                  </div>
                  <div>
                    <dt>{t.factTotal}</dt>
                    <dd>{selected.total} SAR</dd>
                  </div>
                  {selected.party ? (
                    <div>
                      <dt>{t.factParty}</dt>
                      <dd>{selected.party}</dd>
                    </div>
                  ) : null}
                </dl>

                <section className="kz-order-section">
                  <h3>{t.roomsRequested}</h3>
                  <div className="kz-table-wrap">
                    <table className="kz-table">
                      <thead>
                        <tr>
                          <th>{t.roomType}</th>
                          <th>{t.roomsColumn}</th>
                          <th>{t.nightly}</th>
                          <th>{t.amount}</th>
                          {selected.status === 'ACCEPTED' ? <th>{t.checkedIn}</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {selected.lines.map((line) => (
                          <tr key={line.roomTypeId}>
                            <td>
                              {line.roomTypeName}
                              {line.quoted ? (
                                <span className="kz-help"> · {t.fixedPrice}</span>
                              ) : null}
                            </td>
                            <td>{line.rooms}</td>
                            <td>{line.nightly} SAR</td>
                            <td>{line.amount} SAR</td>
                            {selected.status === 'ACCEPTED' ? (
                              <td>
                                {fill(t.checkedInCount, {
                                  done: line.checkedIn,
                                  rooms: line.rooms,
                                })}
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>

                {selected.status === 'SUBMITTED' ? (
                  <section className="kz-order-section">
                    <h3>{t.availabilityTitle}</h3>
                    {availabilityError ? (
                      <p className="kz-error" role="alert">
                        {fill(t.availabilityFailed, { error: availabilityError })}
                      </p>
                    ) : availability?.requestId !== selected.id ? (
                      <p className="kz-help">{t.checkingRooms}</p>
                    ) : (
                      <>
                        <p>
                          <span
                            className="kz-status"
                            data-tone={availability.canAccept ? 'done' : 'problem'}
                          >
                            {availability.canAccept ? t.roomsFree : t.roomsShort}
                          </span>{' '}
                          {availability.canAccept ? t.roomsFreeText : t.roomsShortText}
                        </p>
                        <div className="kz-table-wrap">
                          <table className="kz-table">
                            <thead>
                              <tr>
                                <th>{t.roomType}</th>
                                <th>{t.asked}</th>
                                <th>{t.totalRooms}</th>
                                <th>{t.alreadyBooked}</th>
                                <th>{t.freeRooms}</th>
                                <th>{t.shortRooms}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {availability.lines.map((line) => (
                                <tr key={line.roomTypeId}>
                                  <td>{line.roomTypeName}</td>
                                  <td>{line.asked}</td>
                                  <td>{line.rooms}</td>
                                  <td>{line.booked}</td>
                                  <td>{line.free}</td>
                                  <td>
                                    <span
                                      className="kz-status"
                                      data-tone={line.short === 0 ? 'done' : 'problem'}
                                    >
                                      {line.short === 0 ? t.noneShort : line.short}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </section>
                ) : null}

                {selected.note || selected.decisionNote ? (
                  <section className="kz-order-section">
                    <h3>{t.notesTitle}</h3>
                    <ul className="kz-order-notes">
                      {selected.note ? <li>{selected.note}</li> : null}
                      {selected.decisionNote ? <li>{selected.decisionNote}</li> : null}
                    </ul>
                  </section>
                ) : null}

                {canStay && selected.status === 'ACCEPTED' ? (
                  <section className="kz-order-section">
                    <h3>{t.roomsToUse}</h3>
                    {selected.reservations.length > 0 ? (
                      <div className="kz-stack">
                        <h4>{t.setAsideTitle}</h4>
                        <p className="kz-help">{t.setAsideHelp}</p>
                        <ul className="kz-stack">
                          {selected.reservations.map((reservation) => (
                            <li key={reservation.id}>
                              {reservation.roomName} · {reservation.floorName} ·{' '}
                              {reservation.roomTypeName} ·{' '}
                              {fill(t.roomSleeps, { count: reservation.capacity })}
                              <button
                                type="button"
                                className="kz-button-quiet"
                                disabled={busy}
                                onClick={() => void release(reservation.id)}
                              >
                                {t.releaseRoom}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {stayEnded ? (
                      <p className="kz-help">{t.stayEndedRooms}</p>
                    ) : stillToCheckIn === 0 ? (
                      <p className="kz-help">{t.allCheckedIn}</p>
                    ) : freeRooms.length === 0 ? (
                      <p className="kz-help">{t.noFreeRooms}</p>
                    ) : (
                      <>
                        <p className="kz-help">{t.roomsToUseHelp}</p>
                        <p className="kz-help">
                          {fill(t.stillToCheckIn, { count: stillToCheckIn })}
                        </p>
                        <div className="kz-check-grid">
                          {freeRooms.map((room) => (
                            <label key={room.id} className="kz-check">
                              <input
                                type="checkbox"
                                checked={picked.includes(room.id)}
                                onChange={() => togglePick(room.id)}
                              />
                              <span>
                                {room.name} · {room.floorName} · {room.roomTypeName} ·{' '}
                                {fill(t.roomSleeps, { count: room.capacity })}
                                {room.reserved ? ` · ${t.roomSetAsideMark}` : ''}
                              </span>
                            </label>
                          ))}
                        </div>
                        {picked.length === 0 ? <p className="kz-help">{t.pickRoomsFirst}</p> : null}
                        {picked.length > 0 ? (
                          <div className="kz-stack">
                            <h4>{t.guestsStaying}</h4>
                            <p className="kz-help">{t.guestsStayingHelp}</p>
                            {picked.map((roomId) => {
                              const room = freeRooms.find((row) => row.id === roomId);
                              if (!room) return null;
                              const input = guestInputOf(roomId);
                              return (
                                <div key={roomId} className="kz-form-grid">
                                  <strong>
                                    {room.name} · {fill(t.roomSleeps, { count: room.capacity })}
                                  </strong>
                                  {(
                                    [
                                      ['male', t.men],
                                      ['female', t.women],
                                      ['children', t.children],
                                    ] as const
                                  ).map(([key, text]) => (
                                    <Field key={key} label={text}>
                                      <input
                                        type="number"
                                        min={0}
                                        max={room.capacity}
                                        value={input[key]}
                                        onChange={(event) =>
                                          changeGuests(roomId, { [key]: event.target.value })
                                        }
                                      />
                                    </Field>
                                  ))}
                                  <Field label={t.checkOutTime} hint={t.checkOutTimeHint}>
                                    <input
                                      type="time"
                                      value={input.time}
                                      onChange={(event) =>
                                        changeGuests(roomId, { time: event.target.value })
                                      }
                                    />
                                  </Field>
                                </div>
                              );
                            })}
                          </div>
                        ) : null}
                        {picked.length > 0 && !windowHint && guestProblem() ? (
                          <p className="kz-error" role="alert">
                            {guestProblem()}
                          </p>
                        ) : null}
                        {windowHint ? <p className="kz-help">{windowHint}</p> : null}
                        <div className="kz-order-actions">
                          <button
                            type="button"
                            className="kz-button kz-button-outline"
                            disabled={
                              busy ||
                              picked.every(
                                (id) => freeRooms.find((room) => room.id === id)?.reserved ?? true,
                              )
                            }
                            onClick={() => void setAside()}
                          >
                            {picked.length > 0
                              ? fill(t.setAsideCountSelected, { count: picked.length })
                              : t.setAsideSelected}
                          </button>
                          <button
                            type="button"
                            className="kz-button"
                            disabled={
                              busy ||
                              picked.length === 0 ||
                              windowHint !== null ||
                              guestProblem() !== null
                            }
                            onClick={() => void checkIn()}
                          >
                            {picked.length > 0
                              ? fill(t.checkInCountSelected, { count: picked.length })
                              : t.checkInSelected}
                          </button>
                        </div>
                      </>
                    )}
                  </section>
                ) : null}

                {selected.stays.length > 0 ? (
                  <section className="kz-order-section">
                    <h3>{t.roomsInUse}</h3>
                    <div className="kz-table-wrap">
                      <table className="kz-table">
                        <thead>
                          <tr>
                            <th>{t.room}</th>
                            <th>{t.floor}</th>
                            <th>{t.type}</th>
                            <th>{t.guestsColumn}</th>
                            <th>{t.checkedIn}</th>
                            <th>{t.dueOutColumn}</th>
                            <th>{t.status}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selected.stays.map((stay) => (
                            <tr key={stay.id}>
                              <td>{stay.roomName}</td>
                              <td>{stay.floorName}</td>
                              <td>{stay.roomTypeName}</td>
                              <td>
                                {fill(t.guestsLine, {
                                  male: stay.guests.male,
                                  female: stay.guests.female,
                                  children: stay.guests.children,
                                })}
                              </td>
                              <td>{formatRiyadhDateTime(new Date(stay.checkedInAt))}</td>
                              <td>
                                {formatRiyadhDateTime(new Date(stay.plannedCheckOutAt))}
                                {!stay.checkedOutAt && new Date(stay.plannedCheckOutAt) < new Date()
                                  ? ` · ${t.overdueMark}`
                                  : ''}
                              </td>
                              <td>
                                {stay.checkedOutAt ? (
                                  fill(t.outAt, {
                                    time: formatRiyadhDateTime(new Date(stay.checkedOutAt)),
                                  })
                                ) : canStay ? (
                                  <button
                                    type="button"
                                    className="kz-button-quiet"
                                    disabled={busy}
                                    onClick={() => void checkOut(stay.id)}
                                  >
                                    {t.checkOut}
                                  </button>
                                ) : (
                                  t.inRoom
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : null}
              </>
            ) : null}
            {error ? (
              <p className="kz-error" role="alert">
                {error}
              </p>
            ) : null}
            {saved ? (
              <p className="kz-order-saved" role="status">
                {saved}
              </p>
            ) : null}
            {selected ? (
              <RoomDecisionBar
                selected={selected}
                canDecide={canDecide}
                busy={busy}
                rejecting={rejecting}
                reason={reason}
                roomsShort={
                  availability?.requestId === selected.id ? !availability.canAccept : false
                }
                onReason={setReason}
                onRejecting={setRejecting}
                onReject={() => void decide('reject')}
                onAccept={() => setConfirmAccept(true)}
              />
            ) : null}
            {selected ? (
              <ConfirmDialog
                open={confirmAccept}
                title={t.confirmAcceptTitle}
                confirmLabel={t.confirmAccept}
                cancelLabel={t.back}
                busy={busy}
                onConfirm={() => void decide('accept')}
                onCancel={() => setConfirmAccept(false)}
              >
                {fill(t.confirmAcceptText, {
                  number: selected.number,
                  airline: selected.airlineName,
                  rooms: selected.lines.reduce((sum, line) => sum + line.rooms, 0),
                  from: formatDisplayDate(selected.checkIn),
                  to: formatDisplayDate(selected.checkOut),
                  total: selected.total,
                })}
              </ConfirmDialog>
            ) : null}
          </div>
        )}
      </FormDialog>
    </section>
  );
}

/** What can be done to an open room request now, at the foot of the pop-up. */
function RoomDecisionBar({
  selected,
  canDecide,
  busy,
  rejecting,
  reason,
  roomsShort,
  onReason,
  onRejecting,
  onReject,
  onAccept,
}: {
  selected: RoomRequestRecord;
  canDecide: boolean;
  busy: boolean;
  rejecting: boolean;
  reason: string;
  roomsShort: boolean;
  onReason: (value: string) => void;
  onRejecting: (value: boolean) => void;
  onReject: () => void;
  onAccept: () => void;
}) {
  const t = useCopy(staffRoomRequestsCopy);
  const label = useLabel();

  if (selected.status === 'SUBMITTED' && canDecide && rejecting) {
    return (
      <div className="kz-decision-bar">
        <form
          className="kz-decision-form"
          onSubmit={(event) => {
            event.preventDefault();
            onReject();
          }}
        >
          <label className="kz-field">
            <span className="kz-field-label">{t.rejectTitle}</span>
            <textarea
              rows={2}
              value={reason}
              maxLength={500}
              placeholder={t.rejectPlaceholder}
              autoFocus
              onChange={(event) => onReason(event.target.value)}
            />
          </label>
          <div className="kz-decision-bar-actions">
            <button
              type="button"
              className="kz-button kz-button-outline"
              onClick={() => onRejecting(false)}
            >
              {t.back}
            </button>
            <button
              type="submit"
              className="kz-button kz-button-danger"
              disabled={busy || reason.trim().length < 3}
            >
              {t.reject}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (selected.status === 'SUBMITTED' && canDecide) {
    return (
      <div className="kz-decision-bar">
        <span className="kz-decision-bar-note" data-tone={roomsShort ? 'problem' : undefined}>
          {roomsShort ? t.roomsShortBlock : t.decideHint}
        </span>
        <div className="kz-decision-bar-actions">
          <button
            type="button"
            className="kz-button kz-button-outline"
            onClick={() => onRejecting(true)}
          >
            {t.reject}
          </button>
          <button
            type="button"
            className="kz-button"
            disabled={busy || roomsShort}
            onClick={onAccept}
          >
            {t.accept}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="kz-decision-bar">
      <span className="kz-decision-bar-note">
        {selected.status === 'ACCEPTED'
          ? t.acceptedNote
          : fill(t.statusNote, {
              status: label(ROOM_REQUEST_STATUS_LABELS[selected.status]).toLowerCase(),
            })}
      </span>
    </div>
  );
}

/** What the search box looks in. */
function requestSearchText(row: RoomRequestRecord): string {
  return [row.number, row.airlineName, row.party ?? ''].join(' ');
}
