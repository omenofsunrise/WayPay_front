import React from 'react';
import styled from 'styled-components';
import { formatClientPhoneInput } from '../../../utils/clientPhone';

interface PhoneInputProps {
    name: string;
    value: string;
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
    onKeyPress?: (e: React.KeyboardEvent<HTMLInputElement>) => void; // Добавлено
    placeholder?: string;
    tabIndex?: number;
    disabled?: boolean;
    hasError?: boolean;
    errorMessage?: string;
    customPlaceholder?: string;
    allowInternational?: boolean;
}

const PhoneModalInput: React.FC<PhoneInputProps> = ({ 
    name, 
    value, 
    onChange, 
    onBlur,
    onKeyPress, // Добавлено
    placeholder = '8 (999) 500-50-50', 
    customPlaceholder,
    tabIndex, 
    disabled = false,
    hasError = false,
    errorMessage,
    allowInternational = false
}) => {
    const [isFocused, setIsFocused] = React.useState(false);
    const inputRef = React.useRef<HTMLInputElement>(null);
    const displayValue = formatClientPhoneInput(value, allowInternational);
    
    const showCustomPlaceholder = Boolean(customPlaceholder && !value && !isFocused);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
        const formattedValue = formatClientPhoneInput(
            e.target.value,
            allowInternational
        );
        
        const syntheticEvent = {
            ...e,
            target: {
                ...e.target,
                name,
                value: formattedValue
            }
        };
        
        onChange(syntheticEvent);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
        setIsFocused(false);
        if (onBlur) {
            onBlur(e);
        }
    };

    const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (onKeyPress) {
            onKeyPress(e);
        }
    };

    return (
        <InputContainer>
            <StyledInput
                ref={inputRef}
                name={name}
                type="tel"
                value={displayValue}
                onChange={handleChange}
                onKeyPress={handleKeyPress}
                placeholder={showCustomPlaceholder ? '' : placeholder}
                maxLength={24}
                tabIndex={tabIndex}
                disabled={disabled}
                hasError={hasError}
                onFocus={() => setIsFocused(true)}
                onBlur={handleBlur}
                inputMode="tel"
            />
            {customPlaceholder && (
                <PlaceholderLabel isVisible={showCustomPlaceholder}>
                    {customPlaceholder}
                </PlaceholderLabel>
            )}
            {hasError && errorMessage && (
                <ErrorMessage>
                    {errorMessage}
                </ErrorMessage>
            )}
        </InputContainer>
    );
};

const InputContainer = styled.div`
  position: relative;
  display: inline-block;
  width: 100%;
  margin-right: auto;
`;

const StyledInput = styled.input<{ hasError?: boolean }>`
  padding: 10px 12px;
  border: 1px solid ${({ hasError }) => hasError ? 'rgba(239, 68, 68, 1)' : 'rgba(209, 213, 219, 1)'};
  border-radius: 5px;
  font-size: 14px;
  width: 100%;
  outline: none;
  transition: border-color 0.2s ease;
  height: auto;
  min-height: 38px;
  box-sizing: border-box;
  background-color: white;
  color: black;
  padding: 5px;
  padding-left: 15px;
    
  &:hover {
    border-color: ${({ hasError }) => hasError ? 'rgba(239, 68, 68, 1)' : 'rgba(0, 125, 136, 1)'};
  }

  &:focus {
    border-color: ${({ hasError }) => hasError ? 'rgba(239, 68, 68, 1)' : 'rgba(0, 125, 136, 1)'};
  }

  &::placeholder {
    color: rgba(80, 85, 92, 1);
    opacity: 1;
  }

  &:disabled {
    background-color: rgba(248, 249, 250, 0.9);
    cursor: not-allowed;
  }
`;

const PlaceholderLabel = styled.label<{ isVisible: boolean }>`
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  color: rgba(80, 85, 92, 1);
  pointer-events: none;
  transition: all 0.2s ease;
  font-size: 14px;
  opacity: ${({ isVisible }) => (isVisible ? 1 : 0)};
  background-color: white;
  padding: 0 4px;
`;

const ErrorMessage = styled.span`
  color: rgba(239, 68, 68, 1);
  font-size: 12px;
  margin-top: 4px;
  display: block;
`;

export default PhoneModalInput;
