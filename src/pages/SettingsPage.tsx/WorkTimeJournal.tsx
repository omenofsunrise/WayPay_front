import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import styled from "styled-components";
import WorkTimeService from "../../api/services/workTimeService";
import type { WorkTimeReport } from "../../api/types/workTime";

const toDateInput = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatDuration = (seconds: number) => {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  return `${hours} ч ${String(minutes).padStart(2, "0")} мин`;
};

const getErrorMessage = (error: unknown) => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message || error.message;
  }
  return error instanceof Error ? error.message : "Не удалось загрузить смены";
};

const WorkTimeJournal = () => {
  const today = useMemo(() => toDateInput(new Date()), []);
  const weekAgo = useMemo(() => {
    const value = new Date();
    value.setDate(value.getDate() - 6);
    return toDateInput(value);
  }, []);
  const [from, setFrom] = useState(weekAgo);
  const [to, setTo] = useState(today);
  const [report, setReport] = useState<WorkTimeReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReport(await WorkTimeService.getCompanyReport(from, to));
      setError("");
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const employeeTotals = useMemo(() => {
    const totals = new Map<number, { id: number; name: string; seconds: number }>();
    report?.items.forEach((shift) => {
      const current = totals.get(shift.employeeId);
      totals.set(shift.employeeId, {
        id: shift.employeeId,
        name: shift.employeeName,
        seconds: (current?.seconds ?? 0) + shift.durationSeconds,
      });
    });
    return Array.from(totals.values()).sort((a, b) => b.seconds - a.seconds);
  }, [report]);

  return (
    <Section>
      <Header>
        <div>
          <Title>Рабочее время сотрудников</Title>
          <Subtitle>Начало, завершение и длительность смен</Subtitle>
        </div>
        <ToggleButton type="button" onClick={() => setExpanded((value) => !value)}>
          {expanded ? "Скрыть" : "Показать"}
        </ToggleButton>
      </Header>

      {expanded && (
        <Content>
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
            <Total>
              <span>Всего</span>
              <strong>{formatDuration(report?.totalSeconds ?? 0)}</strong>
            </Total>
          </Filters>

          {error && <ErrorText>{error}</ErrorText>}
          {loading ? (
            <Empty>Загрузка...</Empty>
          ) : employeeTotals.length ? (
            <TableWrap>
              <table>
                <thead>
                  <tr>
                    <th>Сотрудник</th>
                    <th>Отработано</th>
                    <th>Смен</th>
                    <th>Последняя смена</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeTotals.map((employee) => {
                    const shifts = report?.items.filter(
                      (shift) => shift.employeeId === employee.id
                    ) ?? [];
                    const latest = shifts[0];
                    return (
                      <tr key={employee.id}>
                        <td>{employee.name}</td>
                        <td>{formatDuration(employee.seconds)}</td>
                        <td>{shifts.length}</td>
                        <td>
                          {new Date(latest.startedAt).toLocaleString("ru-RU", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {latest.isActive ? " — сейчас" : ""}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <DetailsTitle>История смен</DetailsTitle>
              <table>
                <thead>
                  <tr>
                    <th>Сотрудник</th>
                    <th>Начало</th>
                    <th>Завершение</th>
                    <th>Длительность</th>
                  </tr>
                </thead>
                <tbody>
                  {report?.items.map((shift) => (
                    <tr key={shift.id}>
                      <td>{shift.employeeName}</td>
                      <td>{new Date(shift.startedAt).toLocaleString("ru-RU")}</td>
                      <td>
                        {shift.endedAt
                          ? new Date(shift.endedAt).toLocaleString("ru-RU")
                          : "Смена идёт"}
                      </td>
                      <td>{formatDuration(shift.durationSeconds)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          ) : (
            <Empty>За выбранный период смен нет</Empty>
          )}
        </Content>
      )}
    </Section>
  );
};

const Section = styled.section`
  margin-bottom: 24px;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  background: #fff;
  overflow: hidden;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 18px;
  background: #f9fafa;
`;

const Title = styled.div`
  color: #202124;
  font-size: 17px;
  font-weight: 700;
`;

const Subtitle = styled.div`
  margin-top: 3px;
  color: #6b7280;
  font-size: 13px;
`;

const ToggleButton = styled.button`
  border: 0;
  background: transparent;
  color: #007d88;
  font-weight: 600;
  cursor: pointer;
`;

const Content = styled.div`
  padding: 16px 18px 18px;
`;

const Filters = styled.div`
  display: flex;
  align-items: end;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 14px;
`;

const DateField = styled.label`
  display: grid;
  gap: 4px;
  color: #6b7280;
  font-size: 12px;

  input {
    height: 36px;
    box-sizing: border-box;
    border: 1px solid #d1d5db;
    border-radius: 7px;
    padding: 6px 9px;
    color: #202124;
  }
`;

const Total = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  margin-left: auto;
  color: #6b7280;

  strong {
    color: #007d88;
    font-size: 16px;
  }
`;

const TableWrap = styled.div`
  overflow-x: auto;

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }

  th,
  td {
    padding: 11px 12px;
    border-bottom: 1px solid #eef0f2;
    text-align: left;
  }

  th {
    color: #6b7280;
    font-weight: 500;
  }
`;

const DetailsTitle = styled.div`
  margin: 22px 0 8px;
  color: #202124;
  font-size: 15px;
  font-weight: 700;
`;

const Empty = styled.div`
  padding: 20px 0;
  color: #9ca3af;
  text-align: center;
`;

const ErrorText = styled.div`
  margin-bottom: 12px;
  color: #b71c1c;
  font-size: 14px;
`;

export default WorkTimeJournal;
