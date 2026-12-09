import { useEffect, useMemo, useRef, useState } from "react";
import styled, { createGlobalStyle } from "styled-components";
import subscriptionService, {
  type BillingProduct,
  type ProductOption,
  type WalletInfo,
} from "../api/services/subscriptionService";
import logo from "../assets/logos/vectorLogo.svg";
import { authStorage } from "../api/utils/auth-storage";
import { useAuth } from "../сontext/AuthContext";

const money = (value: number) =>
  `${new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(value)} ₽`;

const optionTitle = (option: ProductOption) => {
  if (option.ones) return `${option.ones} ${option.ones === 1 ? "заявка" : "заявок"}`;
  const months = Math.max(1, Math.round((option.days || 30) / 30));
  return `${months} ${months === 1 ? "месяц" : months < 5 ? "месяца" : "месяцев"}`;
};

const productLabel: Record<string, string> = {
  WaypayCrm: "CRM",
  BlacklistPlus: "ЧС+",
  LoanApplication: "Заявки",
};

const ProductIcon = ({ code }: { code: string }) => {
  if (code === "BlacklistPlus") {
    return <svg viewBox="0 0 24 24"><path d="M12 3 4.5 6v5.2c0 4.7 3.2 8.7 7.5 9.8 4.3-1.1 7.5-5.1 7.5-9.8V6L12 3Z"/><path d="m9 12 2 2 4-4"/></svg>;
  }
  if (code === "LoanApplication") {
    return <svg viewBox="0 0 24 24"><path d="M6 3h9l3 3v15H6V3Z"/><path d="M14 3v4h4M9 11h6M9 15h6"/></svg>;
  }
  return <svg viewBox="0 0 24 24"><path d="M4 4h16v16H4V4Z"/><path d="M8 16v-4m4 4V8m4 8v-6"/></svg>;
};

export default function UnifiedBillingPage() {
  const { authInfo, refresh } = useAuth();
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [products, setProducts] = useState<BillingProduct[]>([]);
  const [amount, setAmount] = useState("5000");
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const productScrolledRef = useRef(false);
  const query = useMemo(() => new URLSearchParams(window.location.search), []);
  const requestedProduct = query.get("product");
  const source = query.get("source");
  const returnUrl = useMemo(() => {
    const value = query.get("returnUrl");
    if (!value) return null;
    try {
      const parsed = new URL(value);
      if (parsed.protocol !== "https:") return null;
      if (parsed.hostname !== "waypay.one" && !parsed.hostname.endsWith(".waypay.one")) return null;
      return parsed.toString();
    } catch {
      return null;
    }
  }, [query]);

  const load = async () => {
    setError("");
    try {
      const [walletData, productData] = await Promise.all([
        subscriptionService.getWallet(),
        subscriptionService.getProducts(),
      ]);
      setWallet(walletData);
      setProducts(productData);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить данные оплаты");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  useEffect(() => {
    if (!requestedProduct || productScrolledRef.current || products.length === 0) return;
    const target = document.getElementById(`billing-product-${requestedProduct}`);
    if (!target) return;
    productScrolledRef.current = true;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [products, requestedProduct]);

  const sortedOperations = useMemo(
    () => [...(wallet?.operations || [])].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    [wallet]
  );

  const topUp = async () => {
    const value = Number(amount.replace(/\s/g, ""));
    if (!Number.isFinite(value) || value < 100) {
      setError("Минимальная сумма пополнения — 100 ₽");
      return;
    }
    setBusy("top-up");
    setError("");
    try {
      const result = await subscriptionService.topUpWallet(value);
      window.location.href = result.paymentUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось начать пополнение");
      setBusy(null);
    }
  };

  const purchase = async (product: BillingProduct, option: ProductOption) => {
    if ((wallet?.balance || 0) < option.cost) {
      setAmount(String(Math.ceil(option.cost - (wallet?.balance || 0))));
      setError(`Недостаточно средств. Пополните счёт минимум на ${money(option.cost - (wallet?.balance || 0))}`);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const key = `${product.code}-${option.days || option.ones}`;
    setBusy(key);
    setError("");
    try {
      await subscriptionService.purchaseFromWallet(product, option);
      await Promise.all([load(), refresh()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось оплатить продукт");
    } finally {
      setBusy(null);
    }
  };

  const logout = () => {
    authStorage.clear();
    window.location.href = "/auth";
  };

  const employee = authInfo?.employee;
  const initials = employee?.fullName?.split(" ").filter(Boolean).slice(0, 2)
    .map((part) => part[0]).join("").toUpperCase() || "WP";

  return (
    <Page>
      <MobileStyles />
      <TopBar>
        <TopBarInner>
          <Logo src={logo} alt="WayPay" />
          <Profile>
            <Avatar>{initials}</Avatar>
            <ProfileText><b>{employee?.fullName || "Пользователь"}</b><span>{employee?.phone || ""}</span></ProfileText>
            {(returnUrl || employee?.licenceActive) && <BackButton onClick={() => { window.location.href = returnUrl || "/credits"; }}>
              {source === "blacklist-plus" ? "Вернуться в ЧС+" : "Вернуться в WayPay"}
            </BackButton>}
            <LogoutButton onClick={logout}>Выйти</LogoutButton>
          </Profile>
        </TopBarInner>
      </TopBar>

      <Shell>
        <PageHeader>
          <div><Eyebrow>WAYPAY · ОПЛАТА</Eyebrow><h1>Продукты и подписки</h1><p>Один баланс для всех сервисов WayPay</p></div>
        </PageHeader>

        {employee?.licenceActive === false && (
          <Notice><NoticeIcon>!</NoticeIcon><div><b>Доступ к WayPay CRM закончился</b><span>Пополните общий баланс и выберите нужный период ниже.</span></div></Notice>
        )}
        {error && <ErrorBox><NoticeIcon>!</NoticeIcon><div><b>Не удалось выполнить действие</b><span>{error}</span></div></ErrorBox>}

        <WalletPanel>
          <BalanceBlock>
            <BalanceIcon><svg viewBox="0 0 24 24"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a2 2 0 0 1 2 2v2H6.5A2.5 2.5 0 0 0 4 11.5v0A2.5 2.5 0 0 0 6.5 14H20v3a2 2 0 0 1-2 2H5.5A2.5 2.5 0 0 1 3 16.5v-9Z"/><path d="M14 9h7v5h-7a2.5 2.5 0 0 1 0-5Z"/></svg></BalanceIcon>
            <div><span>Общий баланс</span><strong>{loading ? "—" : money(wallet?.balance || 0)}</strong><small>Доступен для всех ваших продуктов</small></div>
          </BalanceBlock>
          <TopUpBlock>
            <TopUpLabel>Сумма пополнения</TopUpLabel>
            <TopUpControls>
              <AmountRow><input aria-label="Сумма пополнения" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))} /><span>₽</span></AmountRow>
              <PrimaryButton disabled={busy !== null} onClick={topUp}>{busy === "top-up" ? "Подождите…" : "Пополнить"}</PrimaryButton>
            </TopUpControls>
            <QuickAmounts>{[1000, 3000, 5000, 10000].map((value) => <button key={value} onClick={() => setAmount(String(value))}>+ {new Intl.NumberFormat("ru-RU").format(value)} ₽</button>)}</QuickAmounts>
          </TopUpBlock>
        </WalletPanel>

        <SectionTitle><div><h2>Доступные продукты</h2><p>Выберите тариф и оплатите его с общего баланса</p></div><ProductCount>{products.length} {products.length === 1 ? "продукт" : "продукта"}</ProductCount></SectionTitle>
        <Products>
          {loading ? [0, 1, 2].map((item) => <ProductSkeleton key={item} />) : products.map((product) => (
            <ProductCard id={`billing-product-${product.code}`} key={product.code} $highlighted={requestedProduct === product.code}>
              <ProductHeader>
                <ProductIconWrap><ProductIcon code={product.code} /></ProductIconWrap>
                <div><ProductBadge>{productLabel[product.code] || "WayPay"}</ProductBadge><h3>{product.name}</h3><p>{product.description}</p></div>
              </ProductHeader>
              <Options>
                {product.options.map((option) => {
                  const key = `${product.code}-${option.days || option.ones}`;
                  const canPay = (wallet?.balance || 0) >= option.cost;
                  return <Option key={key}>
                    <div><b>{optionTitle(option)}</b><span>{money(option.cost)}</span></div>
                    <BuyButton $enough={canPay} disabled={busy !== null} onClick={() => purchase(product, option)}>{busy === key ? "Оплата…" : canPay ? "Оплатить" : "Пополнить"}</BuyButton>
                  </Option>;
                })}
              </Options>
            </ProductCard>
          ))}
        </Products>

        <History>
          <HistoryHeader><h2>История операций</h2><p>Пополнения и оплаты с общего счёта</p></HistoryHeader>
          {sortedOperations.length === 0 ? <Empty><EmptyIcon>₽</EmptyIcon><b>Операций пока нет</b><span>Здесь появятся ваши пополнения и оплаты</span></Empty> : sortedOperations.map((operation) => (
            <HistoryRow key={operation.id}>
              <OperationIcon $positive={operation.amount > 0}>{operation.amount > 0 ? "↓" : "↑"}</OperationIcon>
              <div><b>{operation.description}</b><span>{new Date(operation.createdAt).toLocaleString("ru-RU")}</span></div>
              <HistoryAmount $positive={operation.amount > 0}>{operation.amount > 0 ? "+" : ""}{money(operation.amount)}</HistoryAmount>
            </HistoryRow>
          ))}
        </History>
      </Shell>
    </Page>
  );
}

const Page = styled.div`min-height:100vh;background:#f7f9fa;color:#202a3b;font-family:inherit;`;
const TopBar = styled.header`height:72px;background:#fff;border-bottom:1px solid #e6ebef;display:flex;align-items:center;`;
const TopBarInner = styled.div`width:100%;max-width:1240px;margin:0 auto;padding:0 28px;display:flex;align-items:center;justify-content:space-between;box-sizing:border-box;`;
const Logo = styled.img`width:142px;height:auto;`;
const Profile = styled.div`display:flex;align-items:center;gap:12px;`;
const Avatar = styled.div`width:38px;height:38px;border-radius:50%;background:#e2f5f4;color:#007d88;display:grid;place-items:center;font-size:13px;font-weight:700;`;
const ProfileText = styled.div`display:flex;flex-direction:column;gap:2px;max-width:220px;b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}span{font-size:12px;color:#8993a3}`;
const BackButton = styled.button`height:36px;padding:0 14px;border:1px solid #d8e0e7;border-radius:8px;background:#fff;color:#344054;font:inherit;font-size:13px;cursor:pointer;&:hover{border-color:#007d88;color:#007d88}`;
const LogoutButton = styled(BackButton)`color:#667085;`;
const Shell = styled.main`max-width:1184px;margin:0 auto;padding:38px 28px 64px;box-sizing:border-box;`;
const PageHeader = styled.div`margin-bottom:26px;h1{font-size:30px;line-height:1.2;margin:5px 0 8px;color:#182230;font-weight:650}p{margin:0;color:#7a8699;font-size:15px}`;
const Eyebrow = styled.span`font-size:11px;letter-spacing:.12em;color:#007d88;font-weight:700;`;
const Notice = styled.div`display:flex;align-items:flex-start;gap:12px;padding:15px 17px;margin-bottom:18px;border:1px solid #f1d59f;border-radius:10px;background:#fffaf0;color:#774f0b;div{display:flex;flex-direction:column;gap:3px}b{font-size:14px}span{font-size:13px;line-height:1.45}`;
const ErrorBox = styled(Notice)`border-color:#fac7c3;background:#fff5f4;color:#a42a22;`;
const NoticeIcon = styled.div`flex:0 0 22px;width:22px;height:22px;border-radius:50%;background:currentColor;color:#fff!important;display:grid!important;place-items:center;font-weight:700;font-size:13px;`;
const WalletPanel = styled.section`display:grid;grid-template-columns:minmax(280px,.8fr) minmax(420px,1.2fr);background:#fff;border:1px solid #e1e7ec;border-radius:12px;box-shadow:0 1px 2px rgba(16,24,40,.03);overflow:hidden;margin-bottom:34px;@media(max-width:800px){grid-template-columns:1fr}`;
const BalanceBlock = styled.div`padding:25px 26px;display:flex;align-items:center;gap:17px;background:linear-gradient(135deg,#007d88 0%,#006a73 100%);color:#fff;div:last-child{display:flex;flex-direction:column}span{font-size:13px;opacity:.8}strong{font-size:30px;line-height:1.15;margin:5px 0;font-weight:650}small{font-size:11px;opacity:.7}`;
const BalanceIcon = styled.div`width:48px;height:48px;flex:0 0 48px;border-radius:12px;background:rgba(255,255,255,.14);display:grid!important;place-items:center;svg{width:27px;fill:none;stroke:#fff;stroke-width:1.7;stroke-linejoin:round}`;
const TopUpBlock = styled.div`padding:22px 26px;`;
const TopUpLabel = styled.div`font-size:13px;color:#596579;margin-bottom:8px;font-weight:500;`;
const TopUpControls = styled.div`display:grid;grid-template-columns:1fr 150px;gap:10px;@media(max-width:520px){grid-template-columns:1fr}`;
const AmountRow = styled.div`display:flex;align-items:center;border:1px solid #cfd8e2;border-radius:8px;background:#fff;transition:.15s;:focus-within{border-color:#007d88;box-shadow:0 0 0 3px rgba(0,125,136,.1)}input{width:100%;min-width:0;padding:11px 13px;border:0;outline:0;font:inherit;font-size:15px;background:transparent;color:#202a3b}span{padding-right:13px;color:#7a8699}`;
const PrimaryButton = styled.button`padding:11px 18px;border:1px solid #007d88;border-radius:8px;background:#007d88;color:#fff;font:inherit;font-size:14px;font-weight:500;cursor:pointer;&:hover:not(:disabled){background:#006a73}&:disabled{opacity:.55;cursor:default}`;
const QuickAmounts = styled.div`display:flex;gap:7px;flex-wrap:wrap;margin-top:9px;button{border:0;background:transparent;color:#007d88;font:inherit;font-size:11px;padding:2px 0;cursor:pointer;&:not(:last-child):after{content:"\00b7";color:#c4cbd3;margin-left:7px}}`;
const SectionTitle = styled.div`display:flex;justify-content:space-between;align-items:center;margin-bottom:15px;h2{font-size:19px;margin:0 0 5px;font-weight:600}p{font-size:13px;color:#7a8699;margin:0}`;
const ProductCount = styled.span`padding:5px 9px;border-radius:6px;background:#e9f6f5;color:#007d88;font-size:11px;font-weight:600;`;
const Products = styled.div`display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px;margin-bottom:30px;@media(max-width:960px){grid-template-columns:repeat(2,minmax(0,1fr))}@media(max-width:640px){grid-template-columns:1fr}`;
const ProductCard = styled.section<{ $highlighted?: boolean }>`padding:20px;border:1px solid ${p=>p.$highlighted?"#007d88":"#e1e7ec"};border-radius:12px;background:#fff;box-shadow:${p=>p.$highlighted?"0 0 0 3px rgba(0,125,136,.1)":"0 1px 2px rgba(16,24,40,.025)"};display:flex;flex-direction:column;min-height:280px;transition:.18s;&:hover{border-color:#b6d7d8;box-shadow:0 5px 16px rgba(16,24,40,.055);transform:translateY(-1px)}`;
const ProductSkeleton = styled(ProductCard)`background:linear-gradient(90deg,#fff 25%,#f4f6f7 50%,#fff 75%);background-size:200% 100%;animation:pulse 1.4s infinite;@keyframes pulse{to{background-position:-200% 0}}`;
const ProductHeader = styled.div`display:flex;gap:13px;margin-bottom:18px;min-height:102px;h3{font-size:17px;margin:5px 0 5px;font-weight:600;color:#202a3b}p{margin:0;color:#7a8699;font-size:12px;line-height:1.45}`;
const ProductIconWrap = styled.div`width:42px;height:42px;flex:0 0 42px;border-radius:9px;background:#e9f6f5;display:grid;place-items:center;color:#007d88;svg{width:23px;height:23px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}`;
const ProductBadge = styled.span`font-size:9px;letter-spacing:.09em;font-weight:700;color:#007d88;text-transform:uppercase;`;
const Options = styled.div`display:grid;gap:7px;margin-top:auto;`;
const Option = styled.div`display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid #edf0f3;div{display:flex;flex-direction:column;gap:2px}b{font-size:12px;font-weight:500}span{font-size:13px;color:#007d88;font-weight:650}`;
const BuyButton = styled.button<{ $enough:boolean }>`padding:7px 11px;border:1px solid ${p=>p.$enough?"#007d88":"#d5dde4"};border-radius:7px;background:${p=>p.$enough?"#fff":"#f8fafb"};color:${p=>p.$enough?"#007d88":"#5f6c7d"};font:inherit;font-size:11px;cursor:pointer;&:hover:not(:disabled){background:${p=>p.$enough?"#edf8f7":"#f0f3f5"}}&:disabled{opacity:.5;cursor:default}`;
const History = styled.section`border:1px solid #e1e7ec;border-radius:12px;background:#fff;overflow:hidden;`;
const HistoryHeader = styled.div`padding:19px 21px;border-bottom:1px solid #edf0f3;h2{font-size:17px;margin:0 0 4px;font-weight:600}p{font-size:12px;color:#7a8699;margin:0}`;
const HistoryRow = styled.div`display:grid;grid-template-columns:36px 1fr auto;align-items:center;gap:12px;padding:13px 21px;border-bottom:1px solid #edf0f3;&:last-child{border-bottom:0}>div:nth-child(2){display:flex;flex-direction:column;gap:3px}b{font-size:13px;font-weight:500}span{font-size:11px;color:#8b95a5}`;
const OperationIcon = styled.div<{ $positive:boolean }>`width:32px;height:32px;border-radius:8px;background:${p=>p.$positive?"#e9f7f0":"#fff1f0"};color:${p=>p.$positive?"#16845b":"#c43d36"};display:grid;place-items:center;font-weight:700;`;
const HistoryAmount = styled.strong<{ $positive:boolean }>`color:${p=>p.$positive?"#16845b":"#202a3b"};white-space:nowrap;font-size:13px;`;
const Empty = styled.div`padding:38px 20px;display:flex;align-items:center;flex-direction:column;text-align:center;color:#7a8699;b{font-size:13px;color:#4b5668;margin:8px 0 3px}span{font-size:12px}`;
const EmptyIcon = styled.div`width:36px;height:36px;border-radius:50%;background:#eef3f5;color:#8993a3;display:grid;place-items:center;font-weight:600;`;

const MobileStyles = createGlobalStyle`@media (max-width: 700px) {
  ${TopBar}{height:64px}
  ${TopBarInner}{padding:0 16px}
  ${Logo}{width:112px}
  ${ProfileText}, ${Avatar}, ${BackButton}{display:none}
  ${Shell}{padding:26px 16px 44px}
  ${PageHeader}{h1{font-size:25px}p{font-size:13px}}
  ${WalletPanel}{margin-bottom:28px}
  ${BalanceBlock}{padding:21px}
  ${TopUpBlock}{padding:19px}
  ${SectionTitle}{align-items:flex-start}
  ${ProductCount}{display:none}
  ${LogoutButton}{display:block;height:34px;padding:0 12px}
}`;
