import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import styled from "styled-components";
import WorkTimeService, {
  START_SHIFT_AFTER_PIN_KEY,
  WORK_TIME_LOCK_EVENT,
  WORK_TIME_STATUS_CHANGED_EVENT,
} from "../../../api/services/workTimeService";
import type {
  WorkTimeReport,
  WorkTimeStatus,
} from "../../../api/types/workTime";
import {
  CONTRACT_FILTER_OPENED_EVENT,
  WORK_TIME_OPENED_EVENT,
} from "./popupEvents";

const toDateInput = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatDuration = (seconds: number, showSeconds = false) => {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const restSeconds = safeSeconds % 60;
  const base = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
  return showSeconds ? `${base}:${String(restSeconds).padStart(2, "0")}` : base;
};

const getErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message;
  }
  return error instanceof Error
    ? error.message
    : "Не удалось выполнить операцию";
};

const WorkTimeControl = () => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [status, setStatus] = useState<WorkTimeStatus | null>(null);
  const [report, setReport] = useState<WorkTimeReport | null>(null);
  const [now, setNow] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [error, setError] = useState("");
  const today = useMemo(() => toDateInput(new Date()), []);
  const weekAgo = useMemo(() => {
    const value = new Date();
    value.setDate(value.getDate() - 6);
    return toDateInput(value);
  }, []);
  const [from, setFrom] = useState(weekAgo);
  const [to, setTo] = useState(today);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await WorkTimeService.getCurrent());
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }, []);

  const loadReport = useCallback(async () => {
    setReportLoading(true);
    try {
      const result = await WorkTimeService.getMyReport(from, to);
      setReport(result);
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setReportLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    loadStatus();
    const refreshInterval = window.setInterval(loadStatus, 60_000);
    window.addEventListener(WORK_TIME_STATUS_CHANGED_EVENT, loadStatus);
    return () => {
      window.clearInterval(refreshInterval);
      window.removeEventListener(WORK_TIME_STATUS_CHANGED_EVENT, loadStatus);
    };
  }, [loadStatus]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const closeWhenFilterOpens = () => setIsOpen(false);
    window.addEventListener(
      CONTRACT_FILTER_OPENED_EVENT,
      closeWhenFilterOpens
    );
    return () =>
      window.removeEventListener(
        CONTRACT_FILTER_OPENED_EVENT,
        closeWhenFilterOpens
      );
  }, []);

  useEffect(() => {
    if (isOpen) loadReport();
  }, [isOpen, loadReport]);

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, []);

  const currentSeconds = status?.currentShift
    ? Math.max(
        0,
        Math.floor(
          (now - new Date(status.currentShift.startedAt).getTime()) / 1000
        )
      )
    : 0;

  const toggleShift = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const isEndingShift = Boolean(status?.currentShift);
      const nextStatus = isEndingShift
        ? await WorkTimeService.stop()
        : await WorkTimeService.start();
      setStatus(nextStatus);
      setNow(Date.now());
      setError("");
      window.dispatchEvent(new Event(WORK_TIME_STATUS_CHANGED_EVENT));
      if (isEndingShift) {
        sessionStorage.setItem(START_SHIFT_AFTER_PIN_KEY, "1");
        setIsOpen(false);
        window.dispatchEvent(new Event(WORK_TIME_LOCK_EVENT));
      } else {
        await loadReport();
      }
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  const togglePanel = () => {
    const nextIsOpen = !isOpen;
    if (nextIsOpen) {
      window.dispatchEvent(new Event(WORK_TIME_OPENED_EVENT));
    }
    setIsOpen(nextIsOpen);
  };

  return (
    <Root ref={rootRef}>
      <TimerButton
        type="button"
        $active={Boolean(status?.currentShift)}
        onClick={togglePanel}
        title="Учёт рабочего времени"
      >
        <StatusDot $active={Boolean(status?.currentShift)} />
        {status?.currentShift
          ? formatDuration(currentSeconds, true)
          : "Рабочее время"}
      </TimerButton>

      {isOpen && (
        <Panel>
          <PanelHeader>
            <div>
              <PanelTitle>Рабочее время</PanelTitle>
              <PanelSubtitle>
                {status?.currentShift
                  ? `Смена начата ${new Date(
                      status.currentShift.startedAt
                    ).toLocaleTimeString("ru-RU", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : `Сегодня ${formatDuration(status?.todaySeconds ?? 0)}`}
              </PanelSubtitle>
            </div>
            <ShiftButton
              type="button"
              $active={Boolean(status?.currentShift)}
              onClick={toggleShift}
              disabled={loading}
            >
              {loading
                ? "Подождите..."
                : status?.currentShift
                ? "Смена закончилась"
                : "Начать смену"}
            </ShiftButton>
          </PanelHeader>

          <Filters>
            <DateField>
              <span>От</span>
              <input
                type="date"
                value={from}
                max={to}
                onChange={(event) => setFrom(event.target.value)}
              />
            </DateField>
            <DateField>
              <span>До</span>
              <input
                type="date"
                value={to}
                min={from}
                onChange={(event) => setTo(event.target.value)}
              />
            </DateField>
          </Filters>

          <Summary>
            <span>Всего</span>
            <strong>{formatDuration(report?.totalSeconds ?? 0)}</strong>
          </Summary>

          {error && <ErrorText>{error}</ErrorText>}
          <ShiftList>
            {reportLoading ? (
              <EmptyText>Загрузка...</EmptyText>
            ) : report?.items.length ? (
              report.items.map((shift) => (
                <ShiftRow key={shift.id}>
                  <ShiftInfo>
                    <span>
                      {new Date(shift.startedAt).toLocaleDateString("ru-RU")} ·{" "}
                      {new Date(shift.startedAt).toLocaleTimeString("ru-RU", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {shift.endedAt
                        ? ` — ${new Date(shift.endedAt).toLocaleTimeString(
                            "ru-RU",
                            { hour: "2-digit", minute: "2-digit" }
                          )}`
                        : " — сейчас"}
                    </span>
                  </ShiftInfo>
                  <ShiftDuration>{formatDuration(shift.durationSeconds)}</ShiftDuration>
                </ShiftRow>
              ))
            ) : (
              <EmptyText>За выбранный период смен нет</EmptyText>
            )}
          </ShiftList>
        </Panel>
      )}
    </Root>
  );
};

const Root = styled.div`
  position: relative;
`;

const TimerButton = styled.button<{ $active: boolean }>`
  height: 36px;
  min-width: 136px;
  padding: 0 12px;
  border: 1px solid ${({ $active }) => ($active ? "#007d88" : "#d1d5db")};
  border-radius: 8px;
  background: ${({ $active }) => ($active ? "#e6f6f7" : "#fff")};
  color: #202124;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  white-space: nowrap;
`;

const StatusDot = styled.span<{ $active: boolean }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $active }) => ($active ? "#16a34a" : "#9ca3af")};
  box-shadow: ${({ $active }) =>
    $active ? "0 0 0 3px rgba(22, 163, 74, 0.15)" : "none"};
`;

const Panel = styled.div`
  position: absolute;
  top: 8px;
  /* Показываем панель слева от кнопки, чтобы она не заходила под фильтр
     страницы, закреплённый у правого края. */
  right: calc(100% + 12px);
  width: min(440px, calc(100vw - 32px));
  max-height: min(620px, calc(100vh - 80px));
  overflow: auto;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 12px;
  box-shadow: 0 14px 38px rgba(15, 23, 42, 0.18);
  padding: 16px;
  z-index: 120;
  text-align: left;

  @media (max-width: 700px) {
    right: 0;
    width: min(440px, calc(100vw - 32px));
  }
`;

const PanelHeader = styled.div`
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
`;

const PanelTitle = styled.div`
  font-size: 17px;
  font-weight: 700;
`;

const PanelSubtitle = styled.div`
  margin-top: 3px;
  color: #6b7280;
  font-size: 12px;
`;

const ShiftButton = styled.button<{ $active: boolean }>`
  border: 0;
  border-radius: 8px;
  padding: 9px 12px;
  color: #fff;
  background: ${({ $active }) => ($active ? "#dc2626" : "#007d88")};
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;

  &:disabled {
    opacity: 0.6;
    cursor: wait;
  }
`;

const Filters = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 16px;
`;

const DateField = styled.label`
  display: grid;
  gap: 4px;
  color: #6b7280;
  font-size: 11px;
  text-align: left;

  input {
    border: 1px solid #d1d5db;
    border-radius: 7px;
    padding: 7px 8px;
    font: inherit;
    color: #111827;
  }
`;

const Summary = styled.div`
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #f3f4f6;
  display: flex;
  justify-content: space-between;
  color: #4b5563;
  font-size: 13px;

  strong {
    color: #007d88;
    font-size: 15px;
  }
`;

const ShiftList = styled.div`
  margin-top: 10px;
`;

const ShiftRow = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 2px;
  border-bottom: 1px solid #eef0f2;
`;

const ShiftInfo = styled.div`
  min-width: 0;
  color: #6b7280;
  font-size: 12px;
`;

const ShiftDuration = styled.strong`
  color: #111827;
  font-size: 13px;
  white-space: nowrap;
`;

const EmptyText = styled.div`
  padding: 22px 4px;
  text-align: left;
  color: #9ca3af;
  font-size: 13px;
`;

const ErrorText = styled.div`
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 7px;
  color: #b91c1c;
  background: #fef2f2;
  font-size: 12px;
`;

export default WorkTimeControl;
