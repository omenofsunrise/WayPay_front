import React, { useRef, useState } from "react";
import styled from "styled-components";
import {
  FaIdCard,
  FaEllipsisV,
  FaMapMarkerAlt,
  FaBirthdayCake,
  FaExclamationTriangle,
} from "react-icons/fa";
import type { Blacklist } from "../../../api/types/blacklist";

type CatalogStatus = "blacklist" | "active" | "completed";

const Card = styled.div<{ $status: CatalogStatus }>`
  background: white;
  border-radius: 12px;
  border: 1px solid rgba(209, 213, 219, 1);
  padding: 20px;
  margin: 0;
  margin-bottom: 16px;
  cursor: default;
  transition: transform 0.2s, box-shadow 0.2s;
  position: relative;

  ${(props) =>
    props.$status === "blacklist" &&
    `
    border-color: #EF4444;
    background: linear-gradient(135deg, #ffffff 0%, #fff5f5 100%);
  `}

  ${(props) =>
    props.$status === "active" &&
    `
    border-color: #F59E0B;
    background: linear-gradient(135deg, #ffffff 0%, #fffbeb 100%);
  `}

  ${(props) =>
    props.$status === "completed" &&
    `
    border-color: #10B981;
    background: linear-gradient(135deg, #ffffff 0%, #f0fdf4 100%);
  `}

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  }

  @media (max-width: 768px) {
    padding: 14px;
  }
`;

const CardContent = styled.div`
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  width: 100%;
`;

const CardTitle = styled.h3`
  font-size: 18px;
  font-weight: 600;
  margin: 0 0 12px 0;
  color: #333;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-right: 50px;

  @media (max-width: 768px) {
    font-size: 16px;
    padding-right: 0;
    gap: 8px;
    flex-wrap: wrap;
  }
`;

const CardTitleText = styled.span<{ $status: CatalogStatus }>`
  display: inline-block;
  ${(props) =>
    props.$status === "blacklist" &&
    `
    margin-left: 170px;
  `}
  ${(props) =>
    props.$status === "active" &&
    `
    margin-left: 130px;
  `}
  ${(props) =>
    props.$status === "completed" &&
    `
    margin-left: 215px;
  `}

  @media (max-width: 480px) {
    margin-left: 0;
    margin-top: 42px;
  }
`;

const InfoGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 16px;
  width: 100%;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`;

const InfoItem = styled.div<{ $isHidden?: boolean }>`
  display: flex;
  flex-direction: column;
  min-height: 50px;

  ${(props) =>
    props.$isHidden &&
    `
    filter: blur(4px);
    user-select: none;
    pointer-events: none;
    opacity: 0.6;
  `}
`;

const InfoLabel = styled.span`
  font-size: 12px;
  color: rgba(107, 114, 128, 1);
  margin-bottom: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
`;

const InfoValue = styled.span<{
  $highlight?: boolean;
  $status?: CatalogStatus;
}>`
  font-size: 14px;
  font-weight: ${(props) => (props.$highlight ? "600" : "400")};
  color: ${(props) => {
    if (props.$status === "blacklist") return "#EF4444";
    if (props.$status === "active") return "#B45309";
    if (props.$status === "completed") return "#047857";
    if (props.$highlight) return "#007D88";
    return "#111827";
  }};
  min-height: 20px;
  display: flex;
  align-items: center;
`;

const IconWrapper = styled.span`
  color: rgba(107, 114, 128, 0.8);
  display: flex;
  align-items: center;
`;

const LeftBadge = styled.div<{ $type: CatalogStatus }>`
  position: absolute;
  top: 15px;
  left: 15px;
  background: ${({ $type }) => {
    if ($type === "blacklist") return "#000000";
    if ($type === "completed") return "#059669";
    return "#F59E0B";
  }};
  color: ${({ $type }) => ($type === "blacklist" ? "#EF4444" : "white")};
  padding: 6px 10px;
  border-radius: 6px;
  font-weight: 700;
  font-size: 16px;
  display: flex;
  align-items: center;
  gap: 6px;
  box-shadow: ${({ $type }) =>
    $type === "blacklist"
      ? "0 2px 12px rgba(239, 68, 68, 0.5)"
      : $type === "completed"
      ? "0 2px 12px rgba(5, 150, 105, 0.35)"
      : "0 2px 12px rgba(245, 158, 11, 0.5)"};
  z-index: 10;
`;

export interface BlackCatalogItem {
  id: number;
  fullname: string;
  doc: string;
  address: string;
  birthdate: string;
  is_swindler?: boolean;
  debt_ending_at?: string;
}

interface BlackCatalogCardProps {
  item: Blacklist;
}

const BlackCatalogCard: React.FC<BlackCatalogCardProps> = ({ item }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const status: CatalogStatus = (() => {
    if (!item.debtEndingAt) return "blacklist";
    const endDate = new Date(item.debtEndingAt);
    if (Number.isNaN(endDate.getTime())) return "active";
    const today = new Date();
    const todayStart = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );
    const endDateStart = new Date(
      endDate.getFullYear(),
      endDate.getMonth(),
      endDate.getDate()
    );
    return endDateStart >= todayStart ? "active" : "completed";
  })();

  React.useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(!isMenuOpen);
  };

  return (
    <Card $status={status}>
      {status === "blacklist" && (
        <LeftBadge $type="blacklist">
          <FaExclamationTriangle size={14} />
          Чёрный список
        </LeftBadge>
      )}

      {status === "active" && (
        <LeftBadge $type="active">
          <FaExclamationTriangle size={14} />
          Оформлен
        </LeftBadge>
      )}

      {status === "completed" && (
        <LeftBadge $type="completed">
          <FaExclamationTriangle size={14} />
          Оформление завершено
        </LeftBadge>
      )}

      <CardContent>
        <CardTitle>
          <CardTitleText $status={status}>
            {item.fullName || "Не указано"}
          </CardTitleText>
        </CardTitle>

        <InfoGrid>
          <InfoItem>
            <InfoLabel>
              <IconWrapper>
                <FaIdCard size={12} />
              </IconWrapper>
              ID
            </InfoLabel>
            <InfoValue $status={status}>
              {item.id}
            </InfoValue>
          </InfoItem>

          <InfoItem>
            <InfoLabel>
              <IconWrapper>
                <FaBirthdayCake size={12} />
              </IconWrapper>
              Дата рождения
            </InfoLabel>
            <InfoValue $status={status}>
              {item?.birthdate?.toString().split("T")[0]}
            </InfoValue>
          </InfoItem>

          <InfoItem>
            <InfoLabel>
              <IconWrapper>
                <FaIdCard size={12} />
              </IconWrapper>
              Документ
            </InfoLabel>
            <InfoValue $status={status}>
              {item.document || "Не указан"}
            </InfoValue>
          </InfoItem>

          <InfoItem>
            <InfoLabel>
              <IconWrapper>
                <FaMapMarkerAlt size={12} />
              </IconWrapper>
              Адрес
            </InfoLabel>
            <InfoValue $status={status}>
              {item.address || "Не указан"}
            </InfoValue>
          </InfoItem>
        </InfoGrid>
      </CardContent>
    </Card>
  );
};

export default BlackCatalogCard;
