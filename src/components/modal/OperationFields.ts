import styled from "styled-components";

export const OperationFields = styled.div<{ $padded?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: 16px;
  width: 100%;
  max-width: ${({ $padded }) => ($padded ? "540px" : "500px")};
  padding: ${({ $padded }) => ($padded ? "20px" : "0")};
  margin-inline: auto;
  box-sizing: border-box;

  & > * {
    min-width: 0;
  }

  & input[type="text"]:not([inputmode="numeric"]) {
    box-sizing: border-box;
    min-width: 0;
    height: 38px;
    padding-left: 12px;
  }
`;
