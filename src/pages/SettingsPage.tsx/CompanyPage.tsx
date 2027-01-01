import { useCallback, useEffect, useState } from "react";
import styled from "styled-components";
import PageLayout from "../../components/ui/Layouts/PageLayout";
import CustomInput from "../../components/ui/fields/CustomInput";
import GrayButton from "../../components/ui/Buttons/GrayButton";
import DarkCyanButton from "../../components/ui/Buttons/DarkCyanButton";
import useCompany from "../../api/hooks/useCompany";
import PhoneModalInput from "../../components/ui/fields/PhoneModalInput";
import ToggleSwitch from "../../components/ui/Toggles/ToggleSwitch";
import companyService from "../../api/services/companyService";
import { useAuth } from "../../сontext/AuthContext";

// ─── Toast ────────────────────────────────────────────────────────────────────

const ToastContainer = styled.div`
  position: fixed;
  top: 20px;
  right: 20px;
  z-index: 1100;
  display: flex;
  flex-direction: column;
  gap: 10px;
`;

const Toast = styled.div<{ $type: "success" | "error" | "warning" }>`
  padding: 14px 20px;
  border-radius: 8px;
  color: white;
  font-size: 14px;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 10px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  animation: slideIn 0.3s ease-out;
  min-width: 280px;
  max-width: 400px;
  background: ${(p) =>
    p.$type === "success"
      ? "#10b981"
      : p.$type === "error"
      ? "#ef4444"
      : "#f59e0b"};

  @keyframes slideIn {
    from {
      transform: translateX(100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
`;

// ─── Icons ────────────────────────────────────────────────────────────────────

const CameraIconSvg = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
    <path
      d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"
      stroke="#999"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="12" cy="13" r="4" stroke="#999" strokeWidth="1.5" />
  </svg>
);

const EditIconSvg = () => (
  <svg width="16" height="16" viewBox="0 0 20 20" fill="none">
    <path
      d="M13 3l4 4L6 18H2v-4L13 3z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const TrashIconSvg = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
    <path
      d="M2 4h12M5 4V2h6v2M6 7v5M10 7v5M3 4l1 10h8l1-10"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const RoundingIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <path
      d="M4 7h7a4 4 0 0 1 0 8H6l3-3m-3 3 3 3"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M16 9h4M18 7v4"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ContractApprovalIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <path
      d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7l-5-5Z"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M14 2v5h5M9 14l2 2 4-4"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const PaymentApprovalIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <path
      d="M22 10H2M6 16h4M14 16h4M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const ActionLogIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M4 5h16M4 10h16M4 15h10M4 20h7" strokeLinecap="round" />
  </svg>
);

const DatabaseIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <ellipse cx="12" cy="5" rx="8" ry="3" stroke="currentColor" strokeWidth="1.8" />
    <path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5" stroke="currentColor" strokeWidth="1.8" />
    <path d="M4 12v7c0 1.7 3.6 3 8 3s8-1.3 8-3v-7" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);

const NameNumberIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
    <path
      d="M4 7h16M4 12h16M4 17h10"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

// ─── Component ────────────────────────────────────────────────────────────────

const CompanyPage = () => {
  const {
    company,
    isLoading,
    error,
    getCompany,
    updateCompany,
    updateCompanyPhoto,
    deleteCompanyPhoto,
    getCompanyPhotoUrl,
  } = useCompany();

  const [formData, setFormData] = useState({
    name: "",
    chief: "",
    city: "",
    officeAddress: "",
    bank: "",
    phone: "",
    inn: "",
    email: "",
    supportPhone: "",
    currentBankCardId: null as number | null,
  });

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [showContextMenu, setShowContextMenu] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });

  const [toasts, setToasts] = useState<
    { id: number; type: "success" | "error" | "warning"; message: string }[]
  >([]);

  const { authInfo, refresh, hasRole } = useAuth();
  const creditAcceptance = authInfo?.employee.creditAcceptance ?? true;
  const paymentAcceptance = authInfo?.employee.paymentAcceptance ?? true;
  const incrementCredits = authInfo?.employee.incrementCreditName ?? false;
  const includeFirstPaymentInProfit =
    authInfo?.employee.includeFirstPaymentInProfit ?? false;
  const investorCashAccountingEnabled =
    authInfo?.employee.investorCashAccountingEnabled ?? true;
  const [isSavingSetting, setIsSavingSetting] = useState(false);
  const [isSavingInvestorCashAccounting, setIsSavingInvestorCashAccounting] =
    useState(false);

  const canEditCompanySettings = hasRole("директор") || hasRole("суперадмин");
  const savedRoundingStep = authInfo?.employee.roundingStep ?? 50;
  // Держим строкой: иначе стёртое поле превращается в 0 и к нему прилипает
  // следующая цифра.
  const [roundingStepInput, setRoundingStepInput] = useState(
    String(savedRoundingStep)
  );
  const [isSavingRounding, setIsSavingRounding] = useState(false);

  // ─── Текущий номер договора (инкрементация) ──────────────────────────────
  // Приходит в данных авторизации. Показываем и даём редактировать только
  // когда включена автоматическая инкрементация номеров договоров.
  const currentNameNumber = authInfo?.employee.currentNameNumber ?? 0;
  const [currentNameNumberInput, setCurrentNameNumberInput] = useState(
    String(currentNameNumber)
  );
  const [isSavingCurrentNameNumber, setIsSavingCurrentNameNumber] =
    useState(false);
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [isExporting, setIsExporting] = useState(false);

  const addToast = useCallback(
    (type: "success" | "error" | "warning", msg: string) => {
      const id = Date.now();
      setToasts((prev) => [...prev, { id, type, message: msg }]);
      setTimeout(
        () => setToasts((prev) => prev.filter((t) => t.id !== id)),
        4000
      );
    },
    []
  );

  const handleCompanyExport = useCallback(async () => {
    if (exportFrom && exportTo && exportFrom > exportTo) {
      addToast("error", "Дата начала не может быть позже даты окончания");
      return;
    }

    setIsExporting(true);
    try {
      await companyService.exportCompanyData(exportFrom, exportTo);
      addToast("success", "Выгрузка компании скачана");
    } catch {
      addToast("error", "Не удалось выгрузить данные компании");
    } finally {
      setIsExporting(false);
    }
  }, [addToast, exportFrom, exportTo]);

  // Значение приходит в данных авторизации: подтягиваем, когда оно пришло или
  // изменилось на сервере, чтобы в поле не висело старое.
  useEffect(() => {
    setRoundingStepInput(String(savedRoundingStep));
  }, [savedRoundingStep]);

  useEffect(() => {
    setCurrentNameNumberInput(String(currentNameNumber));
  }, [currentNameNumber]);

  const handleRoundingStepSave = useCallback(async () => {
    const trimmed = roundingStepInput.trim();
    if (trimmed === "") {
      setRoundingStepInput(String(savedRoundingStep));
      return;
    }

    const value = Number(trimmed);
    if (!Number.isInteger(value) || value < 0 || value > 100) {
      addToast("error", "Округление должно быть целым числом от 0 до 100");
      setRoundingStepInput(String(savedRoundingStep));
      return;
    }

    if (value === savedRoundingStep) return;

    setIsSavingRounding(true);
    try {
      await companyService.updateRoundingStep(value);
      // Шаг приходит в данных авторизации, по нему считает таблица товаров.
      await refresh();
      addToast(
        "success",
        value === 0 ? "Округление отключено" : `Округление — ${value}`
      );
    } catch (error) {
      console.error("Не удалось изменить шаг округления:", error);
      addToast("error", "Не удалось изменить округление");
      setRoundingStepInput(String(savedRoundingStep));
    } finally {
      setIsSavingRounding(false);
    }
  }, [roundingStepInput, savedRoundingStep, addToast, refresh]);

  const handleCurrentNameNumberSave = useCallback(async () => {
    const trimmed = currentNameNumberInput.trim();
    if (trimmed === "") {
      setCurrentNameNumberInput(String(currentNameNumber));
      return;
    }

    const value = Number(trimmed);
    if (!Number.isInteger(value) || value < 0) {
      addToast(
        "error",
        "Текущий номер договора должен быть неотрицательным целым числом"
      );
      setCurrentNameNumberInput(String(currentNameNumber));
      return;
    }

    if (value === currentNameNumber) return;

    setIsSavingCurrentNameNumber(true);
    try {
      // Для установки текущего номера передаём "set" вместо "on"/"off",
      // а само значение — третьим аргументом (его должен принимать
      // companyService.updateSettings).
      await companyService.updateSettings(
        "increment_credit_name",
        "set",
        value
      );
      // currentNameNumber приходит в данных авторизации — перечитываем.
      await refresh();
      addToast("success", `Текущий номер договора установлен: ${value}`);
    } catch (error) {
      console.error("Не удалось изменить текущий номер договора:", error);
      addToast("error", "Не удалось изменить текущий номер договора");
      setCurrentNameNumberInput(String(currentNameNumber));
    } finally {
      setIsSavingCurrentNameNumber(false);
    }
  }, [currentNameNumberInput, currentNameNumber, addToast, refresh]);

  // Журнал действий ведётся по умолчанию. Выключатель для тех, кому он не
  // нужен: после выключения новые действия не записываются, а записанное
  // остаётся до истечения трёх месяцев хранения.
  const actionLogEnabled = authInfo?.employee.actionLogEnabled ?? true;
  const clientDatabaseMode = authInfo?.employee.clientDatabaseMode ?? "shared";
  const canChangeClientDatabase = hasRole("суперадмин");

  const handleClientDatabaseChoice = useCallback(
    async (mode: "shared" | "personal") => {
      if (
        !canChangeClientDatabase ||
        clientDatabaseMode === mode ||
        isSavingSetting
      )
        return;

      const label = mode === "shared" ? "общую" : "личную";
      const details =
        mode === "shared"
          ? "Клиенты будут доступны в общей базе WayPay."
          : "Компания будет видеть только собственных клиентов.";
      if (
        !window.confirm(
          `Переключить компанию на ${label} базу клиентов? ${details}`
        )
      )
        return;

      setIsSavingSetting(true);
      try {
        await companyService.updateSettings("client_database_mode", mode);
        await refresh();
        addToast("success", `Выбрана ${label} база клиентов`);
      } catch (error) {
        console.error("Не удалось выбрать базу клиентов:", error);
        addToast("error", "Не удалось изменить режим базы клиентов");
      } finally {
        setIsSavingSetting(false);
      }
    },
    [
      canChangeClientDatabase,
      clientDatabaseMode,
      isSavingSetting,
      refresh,
      addToast,
    ]
  );

  const handleActionLogChange = useCallback(
    async (checked: boolean) => {
      setIsSavingSetting(true);
      try {
        await companyService.updateSettings(
          "action_log",
          checked ? "on" : "off"
        );
        await refresh();
        addToast(
          "success",
          checked
            ? "Журнал действий включён"
            : "Журнал действий выключен: новые действия не записываются"
        );
      } catch (error) {
        console.error("Не удалось изменить журнал действий:", error);
        addToast("error", "Не удалось изменить журнал действий");
      } finally {
        setIsSavingSetting(false);
      }
    },
    [addToast, refresh]
  );

  const handleCreditAcceptanceChange = useCallback(
    async (checked: boolean) => {
      setIsSavingSetting(true);
      try {
        await companyService.updateSettings(
          "credit_acceptence",
          checked ? "on" : "off"
        );
        // Признак приходит в данных авторизации, и от него зависят кнопки на
        // других страницах. Перечитываем, чтобы они обновились сразу.
        await refresh();
        addToast(
          "success",
          checked
            ? "Подтверждение договоров включено"
            : "Подтверждение договоров выключено"
        );
      } catch (error) {
        console.error("Не удалось изменить настройку:", error);
        addToast("error", "Не удалось изменить настройку");
      } finally {
        setIsSavingSetting(false);
      }
    },
    [addToast, refresh]
  );

  const handlePaymentAcceptanceChange = useCallback(
    async (checked: boolean) => {
      setIsSavingSetting(true);
      try {
        await companyService.updateSettings(
          "payment_acceptence",
          checked ? "on" : "off"
        );
        await refresh();
        addToast(
          "success",
          checked
            ? "Подтверждение платежей включено"
            : "Подтверждение платежей выключено"
        );
      } catch (error) {
        console.error("Не удалось изменить настройку:", error);
        addToast("error", "Не удалось изменить настройку");
      } finally {
        setIsSavingSetting(false);
      }
    },
    [addToast, refresh]
  );

  const handleFirstPaymentProfitChange = useCallback(
    async (checked: boolean) => {
      setIsSavingSetting(true);
      try {
        await companyService.updateSettings(
          "include_first_payment_in_profit",
          checked ? "on" : "off"
        );
        await refresh();
        addToast(
          "success",
          checked
            ? "Первый взнос учитывается как прибыль"
            : "Первый взнос не учитывается как прибыль"
        );
      } catch (error) {
        console.error("Не удалось изменить учёт первого взноса:", error);
        addToast("error", "Не удалось изменить учёт первого взноса");
      } finally {
        setIsSavingSetting(false);
      }
    },
    [addToast, refresh]
  );

  const handleInvestorCashAccountingChange = useCallback(
    async (checked: boolean) => {
      setIsSavingInvestorCashAccounting(true);
      try {
        await companyService.updateSettings(
          "investor_cash_accounting",
          checked ? "on" : "off"
        );
        await refresh();
        addToast(
          "success",
          checked
            ? "Учёт собственной кассы включён"
            : "Учёт собственной кассы выключен"
        );
      } catch {
        addToast("error", "Не удалось изменить учёт собственной кассы");
      } finally {
        setIsSavingInvestorCashAccounting(false);
      }
    },
    [addToast, refresh]
  );

  const handleIncrementalNamesChange = useCallback(
    async (checked: boolean) => {
      setIsSavingSetting(true);
      try {
        await companyService.updateSettings(
          "increment_credit_name",
          checked ? "on" : "off"
        );
        await refresh();
        addToast(
          "success",
          checked
            ? "Подтверждение платежей включено"
            : "Подтверждение платежей выключено"
        );
      } catch (error) {
        console.error("Не удалось изменить настройку:", error);
        addToast("error", "Не удалось изменить настройку");
      } finally {
        setIsSavingSetting(false);
      }
    },
    [addToast, refresh]
  );

  useEffect(() => {
    getCompany();
  }, [getCompany]);

  useEffect(() => {
    if (!company) return;
    setFormData({
      name: company.name || "",
      chief: company.chief || "",
      city: company.city || "",
      officeAddress: company.officeAddress || "",
      bank: company.bank || "",
      phone: company.phone || "",
      inn: company.inn || "",
      email: company.email || "",
      supportPhone: company.supportPhone || "",
      currentBankCardId: company.currentBankCardId || null,
    });
    setPreviewUrl(
      company.photoPath ? getCompanyPhotoUrl(company.photoPath) : null
    );
  }, [company, getCompanyPhotoUrl]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleReset = () => {
    if (!company) return;
    setFormData({
      name: company.name || "",
      chief: company.chief || "",
      city: company.city || "",
      officeAddress: company.officeAddress || "",
      bank: company.bank || "",
      phone: company.phone || "",
      inn: company.inn || "",
      email: company.email || "",
      supportPhone: company.supportPhone || "",
      currentBankCardId: company.currentBankCardId || null,
    });
    setPreviewUrl(
      company.photoPath ? getCompanyPhotoUrl(company.photoPath) : null
    );
  };

  const handleSave = async () => {
    try {
      await updateCompany(formData);
      addToast("success", "Данные компании успешно сохранены");
    } catch (err) {
      console.error(err);
      addToast("error", "Не удалось сохранить данные компании");
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    try {
      await updateCompanyPhoto(file);
      addToast("success", "Логотип успешно обновлён");
      await getCompany();
    } catch (err) {
      console.error(err);
      addToast("error", "Не удалось загрузить логотип");
      setPreviewUrl(
        company?.photoPath ? getCompanyPhotoUrl(company.photoPath) : null
      );
    } finally {
      setIsUploading(false);
      URL.revokeObjectURL(objectUrl);
    }
  };

  const handleRemoveLogo = async () => {
    try {
      await deleteCompanyPhoto();
      setPreviewUrl(null);
      setShowContextMenu(false);
      addToast("success", "Логотип удалён");
      await getCompany();
    } catch (err) {
      console.error(err);
      addToast("error", "Не удалось удалить логотип");
    }
  };

  const handleLogoClick = (e: React.MouseEvent) => {
    if (e.type === "contextmenu") {
      e.preventDefault();
      setMenuPosition({ x: e.clientX, y: e.clientY });
      setShowContextMenu(true);
      return;
    }
    if (e.button === 0) {
      document.getElementById("logo-upload")?.click();
    }
  };

  if (isLoading && !company) {
    return <CompanyPageLayout>Загрузка...</CompanyPageLayout>;
  }

  if (error) {
    return <CompanyPageLayout>Ошибка: {error}</CompanyPageLayout>;
  }

  return (
    <CompanyPageLayout>
      <PageHeading>
        <h1>Данные компании</h1>
        <p>Основные сведения, которые используются при оформлении договоров.</p>
      </PageHeading>

      <CompanyCard>
        <CardHeader>
          <CardTitle>
            <h2>Основная информация</h2>
            <p>Проверьте реквизиты и контактные данные вашей компании.</p>
          </CardTitle>

          <LogoContainer>
            <LogoPreview
              $hasLogo={!!previewUrl}
              onClick={handleLogoClick}
              onContextMenu={handleLogoClick}
              title={
                previewUrl
                  ? "Нажмите для замены логотипа"
                  : "Нажмите для загрузки логотипа"
              }
            >
              {previewUrl ? (
                <>
                  <LogoImage src={previewUrl} alt="Логотип компании" />
                  <EditBadge aria-hidden="true">
                    <EditIconSvg />
                  </EditBadge>
                </>
              ) : (
                <CameraIconSvg />
              )}
            </LogoPreview>

            <input
              type="file"
              onChange={handleFileChange}
              accept="image/*"
              style={{ display: "none" }}
              id="logo-upload"
              disabled={isUploading}
            />
          </LogoContainer>
        </CardHeader>

        <FormGrid>
          <InputGroup>
            <Label>
              Название организации <RequiredMark>*</RequiredMark>
            </Label>
            <CustomInput
              name="name"
              value={formData.name}
              onChange={handleInputChange}
              placeholder="Введите название организации"
            />
          </InputGroup>
          <InputGroup>
            <Label>Учредитель</Label>
            <CustomInput
              name="chief"
              inputType="fullname"
              value={formData.chief}
              onChange={handleInputChange}
              placeholder="Введите ФИО учредителя"
            />
          </InputGroup>
          <InputGroup>
            <Label>
              Населённый пункт <RequiredMark>*</RequiredMark>
            </Label>
            <CustomInput
              name="city"
              value={formData.city}
              onChange={handleInputChange}
              placeholder="Введите населённый пункт"
            />
          </InputGroup>
          <InputGroup>
            <Label>Адрес офиса</Label>
            <CustomInput
              name="officeAddress"
              value={formData.officeAddress}
              onChange={handleInputChange}
              placeholder="Введите адрес офиса"
            />
          </InputGroup>
          <InputGroup>
            <Label>
              Email <RequiredMark>*</RequiredMark>
            </Label>
            <CustomInput
              name="email"
              type="email"
              value={formData.email}
              onChange={handleInputChange}
              placeholder="Введите email"
            />
          </InputGroup>
          <InputGroup>
            <Label>Телефон</Label>
            <PhoneModalInput
              name="phone"
              value={formData.phone}
              onChange={handleInputChange}
            />
          </InputGroup>
          <InputGroup $wide>
            <Label>Телефон поддержки</Label>
            <PhoneModalInput
              name="supportPhone"
              value={formData.supportPhone}
              onChange={handleInputChange}
            />
          </InputGroup>
        </FormGrid>

        <AdditionalSettings>
          <SettingsTitle>Дополнительные настройки</SettingsTitle>
          <SettingsList>
            <DatabaseSettingsSection>
              <SettingContent>
                <SettingIcon>
                  <DatabaseIcon />
                </SettingIcon>
                <SettingText>
                  <SettingName>База клиентов</SettingName>
                  <SettingHint>
                    {canChangeClientDatabase
                      ? "Все компании используют общую базу по умолчанию. Личную базу включает только суперадмин."
                      : "Все компании используют общую базу по умолчанию. Для переключения обратитесь к суперадмину WayPay."}
                  </SettingHint>
                </SettingText>
              </SettingContent>
              {canChangeClientDatabase ? (
                <DatabaseModeActions>
                  <GrayButton
                    width="150px"
                    onClick={() => handleClientDatabaseChoice("personal")}
                    disabled={
                      isSavingSetting || clientDatabaseMode === "personal"
                    }
                  >
                    Личная база
                  </GrayButton>
                  <DarkCyanButton
                    onClick={() => handleClientDatabaseChoice("shared")}
                    disabled={isSavingSetting || clientDatabaseMode === "shared"}
                  >
                    Общая база
                  </DarkCyanButton>
                </DatabaseModeActions>
              ) : (
                <DatabaseModeBadge>
                  {clientDatabaseMode === "shared"
                    ? "Общая база"
                    : "Личная база"}
                </DatabaseModeBadge>
              )}
            </DatabaseSettingsSection>
            <SettingsSection>
              <SettingContent>
                <SettingIcon>
                  <ContractApprovalIcon />
                </SettingIcon>
                <SettingText>
                  <SettingName>Подтверждение договоров</SettingName>
                </SettingText>
              </SettingContent>
              <SettingControl>
                <ToggleSwitch
                  checked={creditAcceptance}
                  onChange={handleCreditAcceptanceChange}
                  disabled={isSavingSetting}
                />
                <SettingStatus $enabled={creditAcceptance}>
                  {isSavingSetting
                    ? "Сохранение..."
                    : creditAcceptance
                    ? "Включено"
                    : "Выключено"}
                </SettingStatus>
              </SettingControl>
            </SettingsSection>

            {canEditCompanySettings && (
              <SettingsSection>
                <SettingContent>
                  <SettingIcon>
                    <PaymentApprovalIcon />
                  </SettingIcon>
                  <SettingText>
                    <SettingName>Первый взнос как прибыль</SettingName>
                  </SettingText>
                </SettingContent>
                <SettingControl>
                  <ToggleSwitch
                    checked={includeFirstPaymentInProfit}
                    onChange={handleFirstPaymentProfitChange}
                    disabled={isSavingSetting}
                  />
                  <SettingStatus $enabled={includeFirstPaymentInProfit}>
                    {isSavingSetting
                      ? "Сохранение..."
                      : includeFirstPaymentInProfit
                      ? "Включено"
                      : "Выключено"}
                  </SettingStatus>
                </SettingControl>
              </SettingsSection>
            )}

            {canEditCompanySettings && (
              <SettingsSection>
                <SettingContent>
                  <SettingIcon>
                    <PaymentApprovalIcon />
                  </SettingIcon>
                  <SettingText>
                    <SettingName>Учитывать собственную кассу</SettingName>
                  </SettingText>
                </SettingContent>
                <SettingControl>
                  <ToggleSwitch
                    aria-label="Учитывать собственную кассу"
                    checked={investorCashAccountingEnabled}
                    onChange={handleInvestorCashAccountingChange}
                    disabled={isSavingInvestorCashAccounting}
                  />
                  <SettingStatus $enabled={investorCashAccountingEnabled}>
                    {isSavingInvestorCashAccounting
                      ? "Сохранение..."
                      : investorCashAccountingEnabled
                      ? "Включено"
                      : "Выключено"}
                  </SettingStatus>
                </SettingControl>
              </SettingsSection>
            )}

            <SettingsSection>
              <SettingContent>
                <SettingIcon>
                  <PaymentApprovalIcon />
                </SettingIcon>
                <SettingText>
                  <SettingName>Подтверждение платежей</SettingName>
                </SettingText>
              </SettingContent>
              <SettingControl>
                <ToggleSwitch
                  checked={paymentAcceptance}
                  onChange={handlePaymentAcceptanceChange}
                  disabled={isSavingSetting}
                />
                <SettingStatus $enabled={paymentAcceptance}>
                  {isSavingSetting
                    ? "Сохранение..."
                    : paymentAcceptance
                    ? "Включено"
                    : "Выключено"}
                </SettingStatus>
              </SettingControl>
            </SettingsSection>

            <SettingsSection>
              <SettingContent>
                <SettingIcon>
                  <ActionLogIcon />
                </SettingIcon>
                <SettingText>
                  <SettingName>Журнал действий</SettingName>
                </SettingText>
              </SettingContent>
              <SettingControl>
                <ToggleSwitch
                  checked={actionLogEnabled}
                  onChange={handleActionLogChange}
                  disabled={isSavingSetting}
                />
                <SettingStatus $enabled={actionLogEnabled}>
                  {isSavingSetting
                    ? "Сохранение..."
                    : actionLogEnabled
                    ? "Включено"
                    : "Выключено"}
                </SettingStatus>
              </SettingControl>
            </SettingsSection>

            <SettingsSection>
              <SettingContent>
                <SettingIcon>
                  <PaymentApprovalIcon />
                </SettingIcon>
                <SettingText>
                  <SettingName>
                    Автоматическая нумерация договоров
                  </SettingName>
                </SettingText>
              </SettingContent>
              <SettingControl>
                <ToggleSwitch
                  checked={incrementCredits}
                  onChange={handleIncrementalNamesChange}
                  disabled={isSavingSetting}
                />
                <SettingStatus $enabled={incrementCredits}>
                  {isSavingSetting
                    ? "Сохранение..."
                    : incrementCredits
                    ? "Включено"
                    : "Выключено"}
                </SettingStatus>
              </SettingControl>
            </SettingsSection>

            {/* Текущий номер договора — показываем только при включённой
                инкрементации. Позволяет посмотреть и изменить счётчик. */}
            {incrementCredits && (
              <SettingsSection>
                <SettingContent>
                  <SettingIcon>
                    <NameNumberIcon />
                  </SettingIcon>
                  <SettingText>
                    <SettingName>Текущий номер договора</SettingName>
                    <SettingHint>
                      Если авто-инкрементация включена - в след договор посдавится этот номер. Можно изменить
                      вручную.
                    </SettingHint>
                  </SettingText>
                </SettingContent>
                <SettingControl>
                  <RoundingStepInput
                    type="text"
                    inputMode="numeric"
                    aria-label="Текущий номер договора"
                    value={currentNameNumberInput}
                    disabled={isSavingCurrentNameNumber}
                    onChange={(e) =>
                      setCurrentNameNumberInput(
                        e.target.value.replace(/[^0-9]/g, "")
                      )
                    }
                    onBlur={handleCurrentNameNumberSave}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                </SettingControl>
              </SettingsSection>
            )}

            {canEditCompanySettings && (
              <SettingsSection>
                <SettingContent>
                  <SettingIcon>
                    <RoundingIcon />
                  </SettingIcon>
                  <SettingText>
                    <SettingName>Округление</SettingName>
                  </SettingText>
                </SettingContent>
                <SettingControl>
                  <RoundingStepInput
                    type="text"
                    inputMode="numeric"
                    aria-label="Округление"
                    value={roundingStepInput}
                    disabled={isSavingRounding}
                    onChange={(e) =>
                      setRoundingStepInput(
                        e.target.value.replace(/[^0-9]/g, "")
                      )
                    }
                    onBlur={handleRoundingStepSave}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                </SettingControl>
              </SettingsSection>
            )}
          </SettingsList>
        </AdditionalSettings>

        {canEditCompanySettings && (
          <ExportSection>
            <ExportSectionText>
              <SettingsTitle>Выгрузка данных компании</SettingsTitle>
              <ExportHint>
                Один Excel-файл со сотрудниками, клиентами, договорами,
                платежами, инвесторами и графиками. Пустые даты выгружают всё.
              </ExportHint>
            </ExportSectionText>
            <ExportControls>
              <ExportDateInput
                type="date"
                aria-label="Дата начала выгрузки"
                value={exportFrom}
                onChange={(event) => setExportFrom(event.target.value)}
              />
              <ExportDateInput
                type="date"
                aria-label="Дата окончания выгрузки"
                value={exportTo}
                onChange={(event) => setExportTo(event.target.value)}
              />
              <DarkCyanButton onClick={handleCompanyExport} disabled={isExporting}>
                {isExporting ? "Формирование..." : "Скачать Excel"}
              </DarkCyanButton>
            </ExportControls>
          </ExportSection>
        )}

        <CardFooter>
          <ButtonsContainer>
            <GrayButton width="120px" onClick={handleReset}>
              Сбросить
            </GrayButton>
            <DarkCyanButton onClick={handleSave} disabled={isLoading}>
              Сохранить изменения
            </DarkCyanButton>
          </ButtonsContainer>
        </CardFooter>
      </CompanyCard>

      {showContextMenu && (
        <>
          <ContextMenuBackdrop onClick={() => setShowContextMenu(false)} />
          <ContextMenu
            style={{ left: menuPosition.x - 200, top: menuPosition.y }}
          >
            <ContextMenuItem
              onClick={() => {
                document.getElementById("logo-upload")?.click();
                setShowContextMenu(false);
              }}
            >
              <EditIconSvg /> Изменить логотип
            </ContextMenuItem>
            <ContextMenuItem $danger onClick={handleRemoveLogo}>
              <TrashIconSvg /> Удалить логотип
            </ContextMenuItem>
          </ContextMenu>
        </>
      )}

      <ToastContainer>
        {toasts.map((t) => (
          <Toast key={t.id} $type={t.type}>
            {t.type === "success" ? "✓ " : t.type === "error" ? "✕ " : "⚠ "}
            {t.message}
          </Toast>
        ))}
      </ToastContainer>
    </CompanyPageLayout>
  );
};

// ─── Styled components ─────────────────────────────────────────────────────────

const CompanyPageLayout = styled(PageLayout)`
  gap: 22px;
  margin: 0;
  padding: 8px 0 36px;
  background: transparent;
`;

const PageHeading = styled.header`
  h1 {
    margin: 0 0 6px;
    color: #172033;
    font-size: 28px;
    font-weight: 700;
    line-height: 1.25;
  }

  p {
    margin: 0;
    color: #8391a7;
    font-size: 14px;
    line-height: 1.5;
  }
`;

const CompanyCard = styled.section`
  width: 100%;
  padding: 26px 32px 0;
  border: 1px solid #e7ebef;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 6px 24px rgba(16, 24, 40, 0.04);
  box-sizing: border-box;

  @media (max-width: 720px) {
    padding: 22px 18px 0;
  }
`;

const AdditionalSettings = styled.section`
  margin-top: 28px;
  padding-top: 14px;
  border-top: 1px solid #edf1f4;
`;

const ExportSection = styled.section`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-top: 18px;
  padding: 18px 20px;
  border: 1px solid #edf1f4;
  border-radius: 12px;
  background: #fbfcfd;

  @media (max-width: 850px) {
    align-items: stretch;
    flex-direction: column;
  }
`;

const ExportSectionText = styled.div`
  min-width: 0;
`;

const ExportHint = styled.p`
  margin: 0;
  color: #8391a7;
  font-size: 13px;
  line-height: 1.45;
`;

const ExportControls = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
`;

const ExportDateInput = styled.input`
  min-width: 138px;
  height: 38px;
  padding: 0 10px;
  border: 1px solid #d8e0e7;
  border-radius: 8px;
  color: #172033;
  background: #fff;
  font: inherit;
`;

const SettingsTitle = styled.h3`
  margin: 0 0 12px;
  color: #172033;
  font-size: 15px;
  font-weight: 600;
`;

const SettingsList = styled.div`
  display: flex;
  flex-direction: column;
  gap: 14px;
`;

const SettingsSection = styled.div`
  min-height: 84px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 16px 20px;
  border: 1px solid #edf1f4;
  border-radius: 12px;
  background: #f8fafb;
  box-sizing: border-box;

  @media (max-width: 600px) {
    flex-direction: column;
    align-items: stretch;
    gap: 16px;
  }
`;

const DatabaseSettingsSection = styled(SettingsSection)`
  align-items: center;
  background: #f7fbfc;
  border: 1px solid #d8e9eb;

  @media (max-width: 720px) {
    align-items: stretch;
    flex-direction: column;
    gap: 16px;
  }
`;

const DatabaseModeActions = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;

  @media (max-width: 520px) {
    > button {
      flex: 1;
      width: auto;
    }
  }
`;

const DatabaseModeBadge = styled.div`
  flex: 0 0 auto;
  padding: 9px 14px;
  color: #087f88;
  font-size: 14px;
  font-weight: 600;
  background: #e7f6f7;
  border-radius: 8px;
`;

const SettingContent = styled.div`
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
`;

const SettingIcon = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 40px;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  color: #168b96;
  background: #eaf7f7;
`;

const SettingText = styled.div`
  min-width: 0;
`;

const SettingName = styled.div`
  color: #344054;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 4px;
`;

const SettingHint = styled.p`
  margin: 0;
  color: #98a2b3;
  font-size: 12px;
  line-height: 1.5;
  max-width: 640px;
`;

const SettingControl = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-shrink: 0;
  gap: 13px;

  @media (max-width: 600px) {
    justify-content: space-between;
    padding-left: 54px;
  }
`;

const RoundingStepInput = styled.input`
  width: 100px;
  height: 42px;
  padding: 0 14px;
  border: 1px solid #d9e0e7;
  border-radius: 9px;
  background: #fff;
  color: #172033;
  font-size: 14px;
  font-weight: 400;
  text-align: left;
  outline: none;
  transition: border-color 0.15s ease;

  &:focus {
    border-color: #007d88;
  }

  &:disabled {
    background: #f4f6f8;
    color: #7a8799;
  }
`;

const SettingStatus = styled.span<{ $enabled: boolean }>`
  min-width: 70px;
  color: ${({ $enabled }) => ($enabled ? "#168b96" : "#98a2b3")};
  font-size: 12px;
  font-weight: 400;
`;

const CardHeader = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 28px;
`;

const CardTitle = styled.div`
  min-width: 0;

  h2 {
    margin: 0 0 5px;
    color: #172033;
    font-size: 21px;
    font-weight: 600;
    line-height: 1.35;
  }

  p {
    margin: 0;
    color: #7a8799;
    font-size: 13px;
    line-height: 1.5;
  }
`;

const LogoContainer = styled.div`
  flex-shrink: 0;
`;

const LogoPreview = styled.div<{ $hasLogo: boolean }>`
  width: 100px;
  height: 100px;
  border-radius: 14px;
  background-color: ${(p) => (p.$hasLogo ? "transparent" : "#f6f8fa")};
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border: 1px solid ${(p) => (p.$hasLogo ? "#dce4ea" : "#cbd5df")};
  position: relative;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    border-color: #007d88;
    background-color: ${(p) => (p.$hasLogo ? "transparent" : "#f0f8f8")};
  }

  &:hover > div:last-child {
    transform: scale(1.06);
  }
`;

const LogoImage = styled.img`
  width: 100%;
  height: 100%;
  object-fit: contain;
`;

const EditBadge = styled.div`
  position: absolute;
  top: -1px;
  right: -1px;
  width: 28px;
  height: 28px;
  border: 1px solid #dce4ea;
  border-radius: 50%;
  color: #53657b;
  background: #f7fafc;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 7px rgba(16, 24, 40, 0.08);
  transition: transform 0.15s ease;
`;

const FormGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px 24px;
  width: 100%;

  @media (max-width: 760px) {
    grid-template-columns: 1fr;
  }
`;

const InputGroup = styled.div<{ $wide?: boolean }>`
  display: flex;
  flex-direction: column;
  grid-column: ${(p) => (p.$wide ? "1 / -1" : "auto")};
  min-width: 0;
  gap: 7px;

  input {
    width: 100%;
    max-width: none;
    height: 44px;
    min-height: 44px;
    padding: 0 14px;
    border-color: #d9e0e7;
    border-radius: 9px;
    color: #26364d;
    font-family: inherit;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
    box-sizing: border-box;

    &::placeholder {
      color: #98a2b3;
    }

    &:focus {
      border-color: #1593a0;
      box-shadow: 0 0 0 3px rgba(21, 147, 160, 0.12);
    }
  }

  @media (max-width: 760px) {
    grid-column: auto;
  }
`;

const Label = styled.label`
  font-size: 13px;
  font-weight: 500;
  color: #475467;
`;

const RequiredMark = styled.span`
  color: #ef4444;
`;

const ButtonsContainer = styled.div`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;

  button {
    min-height: 42px;
    padding: 9px 20px;
  }

  button:first-child {
    margin-right: 0;
    background: #edf0f3;
    color: #3f4e63;
  }
`;

const CardFooter = styled.footer`
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 24px;
  margin-top: 26px;
  padding: 14px 0 22px;
  border-top: 1px solid #edf1f4;

  @media (max-width: 720px) {
    align-items: stretch;
    flex-direction: column;

    ${ButtonsContainer} {
      justify-content: stretch;
    }

    ${ButtonsContainer} button {
      flex: 1;
    }
  }
`;

const ContextMenuBackdrop = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1000;
`;

const ContextMenu = styled.div`
  position: fixed;
  background: white;
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  z-index: 1001;
  min-width: 180px;
  padding: 4px 0;
  border: 1px solid #e5e7eb;
`;

const ContextMenuItem = styled.div<{ $danger?: boolean }>`
  padding: 9px 16px;
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: 14px;
  color: ${(p) => (p.$danger ? "#ef4444" : "#374151")};
  transition: background 0.15s;

  &:hover {
    background: #f9fafb;
  }
`;

export default CompanyPage;
