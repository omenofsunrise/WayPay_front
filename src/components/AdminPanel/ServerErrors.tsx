import { useEffect, useState } from "react";
import { Alert, Button, ConfigProvider, Empty, Input, Table, Tag, Typography } from "antd";
import ruRU from "antd/locale/ru_RU";
import { RefreshCw, Search } from "lucide-react";
import { isAxiosError } from "axios";
import styled from "styled-components";
import adminPanelService, { type ServerErrorEntry } from "../../api/services/adminPanelService";

const moscow = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow", dateStyle: "short", timeStyle: "medium",
});

const Panel = styled.section`
  background: white;
  border: 1px solid #dfe4e8;
  border-radius: 12px;
  padding: clamp(12px, 2vw, 24px);
  color: #172033;
  overflow-wrap: anywhere;
  header, form { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
  header { justify-content: space-between; }
  h2 { margin: 0; font-size: 21px; font-weight: 600; }
  p { color: #626d7d; margin: 6px 0 0; font-size: 14px; }
  form { margin: 22px 0; align-items: flex-end; }
  label { display: grid; gap: 6px; flex: 1 1 155px; font-size: 14px; }
  label:first-child { flex: 2 1 240px; }
  code { font-size: 13px; overflow-wrap: anywhere; }
  .ant-table-row { cursor: pointer; }
  .ant-table-expanded-row td { background: #f6f9fa !important; }
  pre { margin: 10px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
  .ant-table-expanded-row article { max-width: min(950px, 70vw); }
`;

function Details({ entry }: { entry: ServerErrorEntry }) {
  return (
    <article>
      <Typography.Text copyable={{ text: entry.traceId }}>Код запроса · {entry.traceId}</Typography.Text>
      <p>Компания {entry.companyId ?? "—"}  ·  Сотрудник {entry.employeeId ?? "—"}  ·  SQLSTATE {entry.sqlState ?? "—"}</p>
      <pre>{entry.exceptionType}{"\n"}{entry.frames?.length ? entry.frames.join("\n") : "Стек вызовов недоступен"}</pre>
    </article>
  );
}

export default function ServerErrors() {
  const [traceId, setTraceId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [query, setQuery] = useState({ traceId: "", companyId: "" });
  const [entries, setEntries] = useState<ServerErrorEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState("");
  const [page, setPage] = useState(1);
  const [updated, setUpdated] = useState<Date>();
  const filtered = Boolean(query.traceId || query.companyId);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setFailure("");
    setEntries([]);
    setUpdated(undefined);
    setPage(1);
    adminPanelService.getServerErrors({
      traceId: query.traceId || undefined,
      companyId: query.companyId || undefined,
    }, signal).then((data) => {
      if (signal.aborted) return;
      setEntries(data);
      setUpdated(new Date());
    }).catch((error: unknown) => {
      if (signal.aborted) return;
      const status = isAxiosError(error) ? error.response?.status : undefined;
      setFailure(status === 403 ? "Нет доступа к журналу ошибок."
        : status === 404 ? "На сервере пока нет журнала ошибок. Проверьте версию API."
        : status === 400 ? "Проверьте код запроса и ID компании."
        : "Не удалось загрузить журнал. Повторите запрос.");
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [query]);

  function reset() {
    setTraceId("");
    setCompanyId("");
    setQuery({ traceId: "", companyId: "" });
  }

  return (
    <ConfigProvider locale={ruRU} theme={{ token: { colorPrimary: "#007d88", fontFamily: "inherit", borderRadius: 8 } }}>
      <Panel aria-label="Журнал ошибок сервера">
        <header>
          <div>
            <h2>Ошибки сервера</h2>
            <p>Последние 500 ответов 5xx с момента запуска сервера. Время московское.</p>
          </div>
          <Button icon={<RefreshCw size={16} />} loading={loading} onClick={() => setQuery({ ...query })}>
            Обновить
          </Button>
        </header>
        <form onSubmit={(event) => {
          event.preventDefault();
          setQuery({ traceId: traceId.trim(), companyId: companyId.trim() });
        }}>
          <label>Код запроса
            <Input allowClear value={traceId} placeholder="Вставьте код из сообщения об ошибке"
              onChange={(event) => setTraceId(event.target.value)} />
          </label>
          <label>ID компании
            <Input allowClear value={companyId} placeholder="Все компании" inputMode="numeric"
              pattern="[1-9][0-9]{0,18}" title="Укажите положительный целый ID компании"
              onChange={(event) => setCompanyId(event.target.value)} />
          </label>
          <Button type="primary" icon={<Search size={16} />} htmlType="submit">Найти</Button>
          <Button onClick={reset} disabled={!filtered && !traceId && !companyId}>Сбросить</Button>
        </form>
        {failure ? <Alert type="error" showIcon message={failure} /> : (
          <>
            <p role="status" style={{ marginBottom: 12 }}>
              {updated ? `Найдено: ${entries.length} · Обновлено ${moscow.format(updated)}` : "Загрузка журнала…"}
            </p>
            <Table<ServerErrorEntry>
              rowKey="traceId" dataSource={entries} loading={loading} size="middle"
              scroll={{ x: 970 }} tableLayout="fixed"
              pagination={{ current: page, pageSize: 20, showSizeChanger: false, hideOnSinglePage: true, onChange: setPage }}
              locale={{ emptyText: loading ? " " : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={filtered ? "По этим фильтрам ошибок не найдено" : "В журнале пока нет ошибок"} /> }}
              expandable={{ expandRowByClick: true, expandedRowRender: entry => <Details entry={entry} /> }}
              columns={[
                { title: "Дата и время", width: 158, render: (_, e) => moscow.format(new Date(e.timeUtc)) },
                { title: "HTTP", width: 80, render: (_, e) => <Tag color="red">{e.status}</Tag> },
                { title: "Запрос", width: 240, render: (_, e) => <code><b>{e.method}</b> {e.route}</code> },
                { title: "Компания", width: 100, render: (_, e) => e.companyId ?? "—" },
                { title: "Ошибка", render: (_, e) => <code>{e.exceptionType.split(".").pop()}</code> },
                { title: "Код запроса", width: 200, render: (_, e) => (
                  <span onClick={event => event.stopPropagation()}>
                    <Typography.Text code copyable>{e.traceId}</Typography.Text>
                  </span>
                ) },
              ]}
            />
          </>
        )}
      </Panel>
    </ConfigProvider>
  );
}
