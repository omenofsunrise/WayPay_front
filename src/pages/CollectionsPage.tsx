import regionService from "../api/services/regionService";
import type { Region, District } from "../api/types/region";
import CustomInput from "../components/ui/fields/CustomInput";
import PhoneModalInput from "../components/ui/fields/PhoneModalInput";
import { isValidClientPhone } from "../utils/clientPhone";
import { useEffect, useState } from "react";
import { Alert, Button, ConfigProvider, Input, Modal, Popconfirm, Select, Space, Table, Tabs, Tag, Typography, message } from "antd";
import ruRU from "antd/locale/ru_RU";
import { ExternalLink, Info, Plus, RefreshCw } from "lucide-react";
import { isAxiosError } from "axios";
import styled from "styled-components";
import api from "../api/client";
import { useAuth } from "../сontext/AuthContext";

const labels = {
  Ready: "К работе", InProgress: "В работе", Unreachable: "Недоступен",
  Reachable: "Доступен", Completed: "Исполнено",
};
const colors = { Ready: "default", InProgress: "blue", Unreachable: "orange", Reachable: "cyan", Completed: "green" };
type Coverage = { regions: Region[]; districts: District[] };
const emptyCoverage: Coverage = { regions: [], districts: [] };
type Collector = Coverage & { id: number; fullName: string; phone: string; count: number };
type Contact = Pick<Collector, "fullName" | "phone"> & { regionIds: number[]; districtIds: number[] };
type Payment = {
  id: number; creditId: number; paymentDate: string; paymentAmount: number;
  fullName: string; phone: string; collectorId: number | null; status: keyof typeof labels | null;
};
const base = "/collections";
const money = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", minimumFractionDigits: 0 });
const Wrapper = styled.div`
  margin: 0 20px 36px;
  min-width: 0;
  color: #172033;
  h1 { font-size: 30px; font-weight: 550; margin: 18px 0; }
  .toolbar { display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; margin-bottom:18px; }
  .muted { font-size: 13px; color: #64748b; margin-top: 3px; }
  .ant-table-wrapper { overflow: hidden; background: white; border: 1px solid #dfe4e8; border-radius: 12px; }
  .ant-pagination { padding-right: 14px; }
  .ant-alert { margin-bottom: 16px; }
  .collector-notice {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 16px;
    padding: 12px 16px;
    background: #e6f7f7;
    border: 1px solid #91d4d5;
    border-radius: 10px;
    color: #15565b;
    font-size: 14px;
    text-align: left;
  }
  .collector-notice > svg { color: #007d88; }
  .collector-notice > span { flex: 1 1 220px; }
  @media (max-width: 600px) {
    .collector-notice > span { flex-basis: calc(100% - 32px); }
    .collector-notice > button { width: 100%; }
  }
  .ant-typography { overflow-wrap: anywhere; }
`;

function reason(e: unknown) {
  if (isAxiosError(e)) {
    if (e.response?.status === 403) return "Доступ к взысканиям закрыт. Обновите права сотрудника.";
    if (typeof e.response?.data === "string" && e.response.data) return e.response.data;
    if (e.response?.data?.message) return e.response.data.message;
  }
  return "Не удалось выполнить запрос. Попробуйте ещё раз.";
}

function matchesArea(person: Coverage, filter: Coverage) {
  return !filter.regions.length || filter.regions.some(region => {
    if (!person.regions.some(r => r.id === region.id)) return false;
    const wanted = filter.districts.filter(d => d.regionId === region.id);
    const served = person.districts.filter(d => d.regionId === region.id);
    return !wanted.length || !served.length || served.some(d => wanted.some(w => w.id === d.id));
  });
}

function areaText(person: Coverage) {
  return person.regions.map(region => {
    const names = person.districts.filter(d => d.regionId === region.id).map(d => d.name);
    return names.length ? region.name + " — " + names.join(", ") : region.name;
  }).join(" · ");
}

function AreaPicker({ value, onChange, filter = false }: {
  value: Coverage;
  onChange: (area: Coverage) => void;
  filter?: boolean;
}) {
  const [regions, setRegions] = useState<Region[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    Promise.all([regionService.getRegions(), Promise.all(value.regions.map(r => regionService.getDistricts(r.id)))])
      .then(([all, lists]) => {
        if (cancelled) return;
        setRegions(all.sort((a, b) => a.name.localeCompare(b.name, "ru")));
        setDistricts(lists.flat().sort((a, b) => a.name.localeCompare(b.name, "ru")));
      }).catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [value.regions, retry]);

  return <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
    <span>{filter ? "Поиск по территории" : "Территория работы"}</span>
    <Select<number[]> mode="multiple" allowClear showSearch optionFilterProp="label" aria-label="Регионы"
      placeholder={filter ? "Все регионы" : "Выберите регионы"} loading={loading}
      options={regions.map(r => ({ value: r.id, label: r.name }))}
      value={value.regions.map(r => r.id)}
      onChange={ids => onChange({ regions: regions.filter(r => ids.includes(r.id)),
        districts: value.districts.filter(d => ids.includes(d.regionId)) })} />
    {value.regions.map(region => {
      const list = districts.filter(d => d.regionId === region.id);
      if (!list.length && !value.districts.some(d => d.regionId === region.id)) return null;
      return <div key={region.id}>
        <small>{region.name}</small>
        <Select<number[]> mode="multiple" allowClear showSearch optionFilterProp="label" style={{ width: "100%" }}
          aria-label={"Районы — " + region.name} placeholder="Все районы" disabled={loading || error}
          options={list.map(d => ({ value: d.id, label: d.name }))}
          value={value.districts.filter(d => d.regionId === region.id).map(d => d.id)}
          onChange={ids => onChange({ regions: value.regions, districts: [
            ...value.districts.filter(d => d.regionId !== region.id), ...list.filter(d => ids.includes(d.id))
          ] })} />
      </div>;
    })}
    {error && <Alert type="error" message="Не удалось загрузить территории"
      action={<Button onClick={() => setRetry(n => n + 1)}>Повторить</Button>} />}
    {!filter && <small>Если не выбрать районы, взыскатель работает по всему выбранному региону.</small>}
  </div>;
}

const ContactFields = styled.form`
  display: grid;
  gap: 20px;
  padding-top: 12px;
  label { display: grid; gap: 6px; }
  small { color: #64748b; }
  button { justify-self: start; }
`;

function CollectorForm({ edit, busy, onSave }: {
  edit: Collector | "new";
  busy: boolean;
  onSave: (values: Contact) => void;
}) {
  const [area, setArea] = useState<Coverage>(edit === "new" ? emptyCoverage : edit);
  const [fullName, setFullName] = useState(edit === "new" ? "" : edit.fullName);
  const [phone, setPhone] = useState(edit === "new" ? "" : edit.phone);
  const [submitted, setSubmitted] = useState(false);
  const [blurred, setBlurred] = useState(false);
  const phoneError = !phone ? "Введите телефон" : !isValidClientPhone(phone) ? "Введите корректный телефон" : "";

  return (
    <ContactFields onSubmit={event => {
      event.preventDefault();
      setSubmitted(true);
      if (!busy && fullName.trim() && !phoneError) onSave({
        fullName: fullName.trim(), phone,
        regionIds: area.regions.map(r => r.id), districtIds: area.districts.map(d => d.id),
      });
    }}>
      <label>ФИО
        <CustomInput name="fullName" inputType="fullname" placeholder="Иванов Иван Иванович"
          autoFocus maxLength={180} value={fullName} onChange={e => setFullName(e.target.value)}
          hasError={submitted && !fullName.trim()} errorMessage="Введите ФИО" />
      </label>
      <label>Телефон для входа
        <PhoneModalInput name="phone" allowInternational value={phone}
          onChange={e => setPhone(e.target.value)} onBlur={() => setBlurred(true)}
          hasError={(submitted || blurred) && !!phoneError} errorMessage={phoneError} />
        {edit !== "new" && <small>При смене телефона доступ по старому номеру закроется. Все назначения перейдут на новый номер.</small>}
      </label>
      <AreaPicker value={area} onChange={setArea} />
      <Button type="primary" htmlType="submit" loading={busy}>Сохранить</Button>
    </ContactFields>
  );
}

export default function CollectionsPage() {
  const { authInfo, hasRole } = useAuth();
  const director = hasRole("директор") || hasRole("суперадмин");
  const operator = hasRole("суперадмин") || !!authInfo?.employee.permissions?.includes("MANAGE_COLLECTIONS");
  const companyId = authInfo?.employee.companyId;
  const [tab, setTab] = useState("payments");
  const payments = operator && (!director || tab === "payments");
  const [people, setPeople] = useState<Collector[]>([]);
  const [rows, setRows] = useState<Payment[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<number>();
  const [tick, reload] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Collector | "new">();
  const [target, setTarget] = useState<Payment>();
  const [areaFilter, setAreaFilter] = useState(emptyCoverage);
  const [next, setNext] = useState<number>();
  const [toast, holder] = message.useMessage();
  const update = () => reload(n => n + 1);

  useEffect(() => {
    if (!companyId || (!director && !operator)) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setError("");
    Promise.all([
      api.get<Collector[]>(base + "/collectors", { signal }),
      payments ? api.get<{ items: Payment[]; total: number }>(base + "/schedules", {
        signal, params: { page, search: search || undefined, collectorId: filter },
      }) : undefined,
    ]).then(([directory, result]) => {
      if (signal.aborted) return;
      setPeople(directory.data);
      setRows(result?.data.items ?? []);
      setTotal(result?.data.total ?? 0);
      if (result && page > 1 && !result.data.items.length) setPage(1);
    }).catch(e => {
      if (signal.aborted) return;
      setPeople([]); setRows([]); setTotal(0); setError(reason(e));
    }).finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [companyId, director, operator, payments, page, search, filter, tick]);

  async function save(action: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setTarget(undefined);
      setEdit(undefined);
      toast.success(success);
      update();
    } catch (e) {
      toast.error(reason(e));
      if (isAxiosError(e) && [404, 409].includes(e.response?.status ?? 0)) update();
    } finally { setBusy(false); }
  }

  function assign(row: Payment, collectorId: number | null) {
    return save(() => api.put(base + "/schedules/" + row.id, {
      collectorId, previousCollectorId: row.collectorId ?? null,
    }), collectorId ? "Взыскатель назначен" : "Платёж отозван");
  }

  if (!director && !operator) return <Alert type="warning" message="Нет доступа к взысканиям" />;
  const addCollectorButton = director && (
    <Button type="primary" icon={<Plus size={16}/>} onClick={() => setEdit("new")}>Добавить взыскателя</Button>
  );
  const portal = new URL(api.getUri({ url: base + "/portal", params: { company: companyId } }), location.origin).href;
  const candidates = people.filter(c => c.id !== target?.collectorId && matchesArea(c, areaFilter));
  const selected = candidates.find(c => c.id === next);
  const options = people.map(c => ({ value: c.id, label: c.fullName + " · " + c.phone }));
  return (
    <ConfigProvider locale={ruRU} theme={{ token: { colorPrimary: "#007d88", colorLink: "#007d88", colorLinkHover: "#006670", colorLinkActive: "#00545c", fontFamily: "inherit", borderRadius: 8 } }}>
      <Wrapper>
        {holder}
        <div className="toolbar">
          <h1>Взыскания</h1>
          <Button icon={<RefreshCw size={15} />} onClick={update} loading={loading}>Обновить</Button>
        </div>
        {director && operator && <Tabs activeKey={tab} onChange={setTab} items={[
          { key: "payments", label: "Просроченные платежи" }, { key: "people", label: "Взыскатели" },
        ]} />}
        {error && <Alert showIcon type="error" message={error} />}
        {payments ? <>
          <div className="toolbar">
            <Space wrap>
              <Input.Search allowClear placeholder="ФИО, телефон, № договора или платежа" style={{ width: 325 }}
                defaultValue={search} onSearch={v => { setSearch(v.trim()); setPage(1); }} />
              <Select showSearch allowClear optionFilterProp="label" placeholder="Все платежи" style={{ width: 255 }}
                value={filter} onChange={v => { setFilter(v); setPage(1); }}
                options={[{ value: 0, label: "Без взыскателя" }, ...options]} />
            </Space>
            <span>Платежей · {total}</span>
          </div>
          {!loading && !error && !people.length && (
            <div className="collector-notice" role="status">
              <Info size={18} aria-hidden="true" />
              <span>{director
                ? "Чтобы направить платёж на взыскание, добавьте первого взыскателя."
                : "Взыскателей пока нет. Попросите директора или суперадмина добавить взыскателя."}</span>
              {addCollectorButton}
            </div>
          )}
          <Table<Payment> loading={loading} rowKey="id" dataSource={rows} scroll={{ x: 1030 }}
            pagination={{ current: page, pageSize: 30, total, onChange: setPage, showSizeChanger: false, hideOnSinglePage: true }}
            locale={{ emptyText: "Просроченных платежей не найдено" }} columns={[
              { title: "Клиент", render: (_, r) => <>{r.fullName}<div className="muted">{r.phone}</div></> },
              { title: "Договор", render: (_, r) => <>№ {r.creditId}<div className="muted">Платёж № {r.id}</div></> },
              { title: "Дата платежа", render: (_, r) => new Date(r.paymentDate).toLocaleDateString("ru-RU", { timeZone: "Europe/Moscow" }) },
              { title: "Остаток", render: (_, r) => <b>{money.format(r.paymentAmount)}</b> },
              { title: "Взыскатель", render: (_, r) => people.find(c => c.id === r.collectorId)?.fullName ?? "—" },
              { title: "Статус", render: (_, r) => r.status ? <Tag color={colors[r.status]}>{labels[r.status]}</Tag> : "Не направлен" },
              { title: "Действия", render: (_, r) => <Space>
                <Button disabled={busy || people.length === 0} onClick={() => { setTarget(r); setAreaFilter(emptyCoverage); setNext(undefined); }}>
                  {r.collectorId ? "Сменить" : "Направить"}
                </Button>
                {r.collectorId && <Popconfirm title="Отозвать платёж у взыскателя?" okText="Отозвать"
                  onConfirm={() => assign(r, null)}><Button danger type="text" disabled={busy}>Отозвать</Button></Popconfirm>}
              </Space> },
            ]} />
        </> : <>
          <div className="toolbar">
            <div>
              <Typography.Text copyable={{ text: portal }}>Ссылка для входа взыскателей</Typography.Text>
              <div className="muted"><Typography.Link href={portal} target="_blank" rel="noreferrer">Открыть кабинет <ExternalLink size={12}/></Typography.Link></div>
            </div>
            {addCollectorButton}
          </div>
          <Table<Collector> rowKey="id" loading={loading} dataSource={people} scroll={{ x: 700 }}
            locale={{ emptyText: "Пока нет взыскателей" }} pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
            columns={[
              { title: "Взыскатель", dataIndex: "fullName" }, { title: "Телефон", dataIndex: "phone" },
              { title: "Территория работы", render: (_, c) => areaText(c) || "Не указана" },
              { title: "На взыскании", dataIndex: "count" },
              { title: "Действия", render: (_, c) => <Space>
                <Button onClick={() => setEdit(c)}>Изменить</Button>
                <Popconfirm title={"Удалить " + c.fullName + "?"} description="Все назначения будут отозваны. Доступ в кабинет закроется."
                  okText="Удалить" okButtonProps={{ danger: true }}
                  onConfirm={() => save(() => api.delete(base + "/collectors/" + c.id), "Взыскатель удалён")}>
                  <Button danger type="text" disabled={busy}>Удалить</Button>
                </Popconfirm>
              </Space> },
            ]} />
        </>}
        {edit && <Modal open title={edit === "new" ? "Новый взыскатель" : "Изменить взыскателя"}
          onCancel={() => setEdit(undefined)} footer={null}>
          <CollectorForm edit={edit} busy={busy}
            onSave={values => save(() => edit === "new" ? api.post(base + "/collectors", values)
              : api.put(base + "/collectors/" + edit.id, values), "Данные сохранены")} />
        </Modal>}
        {target && <Modal open title={target.collectorId ? "Сменить взыскателя" : "Направить на взыскание"}
          okText={target.collectorId ? "Передать" : "Направить"} okButtonProps={{ disabled: !selected }}
          confirmLoading={busy} onCancel={() => setTarget(undefined)} onOk={() => selected && assign(target, selected.id)}>
          <p>{target.fullName} · Договор № {target.creditId} · {money.format(target.paymentAmount)}</p>
          <AreaPicker filter value={areaFilter} onChange={value => { setAreaFilter(value); setNext(undefined); }} />
          <div style={{ margin: "16px 0 6px" }}>Подходящих взыскателей · {candidates.length}</div>
          <Select showSearch optionFilterProp="label" placeholder="ФИО или телефон взыскателя" style={{ width: "100%" }}
            notFoundContent="Нет подходящих взыскателей"
            options={candidates.map(c => ({ value: c.id, label: c.fullName + " · " + c.phone }))}
            value={selected?.id} onChange={setNext} />
          {selected && <small>{areaText(selected) || "Территория не указана"}</small>}
          {target.collectorId && <p className="muted">Прежний взыскатель потеряет доступ. Новый получит статус «К работе».</p>}
        </Modal>}
      </Wrapper>
    </ConfigProvider>
  );
}
