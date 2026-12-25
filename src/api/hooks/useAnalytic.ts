import { useState, useCallback, useRef } from 'react';
import analyticService from '../services/analyticService';
import type { 
  AnalyticParams, 
  AnalyticResponse, 
  SellInfoResponse,
  GraphResponse,
  DebtDynamicResponse,
  ScheduleAnalitycResponse
} from '../types/analytic';

const useAnalytic = () => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analyticData, setAnalyticData] = useState<AnalyticResponse | null>(null);
  const [sellInfoData, setSellInfoData] = useState<SellInfoResponse | null>(null);
  const [investmentDynamicData, setInvestmentDynamicData] = useState<GraphResponse | null>(null);
  const [debtDynamicData, setDebtDynamicData] = useState<DebtDynamicResponse | null>(null);

  const prepareParams = useCallback((params?: AnalyticParams) => {
    if (!params) return undefined;
    
    if (params.predefinedPeriod === 'Custom') {
      return {
        start: params.start,
        end: params.end
      };
    }
    
    return {
      predefinedPeriod: params.predefinedPeriod
    };
  }, []);

  const itemsRequest = useRef(0);
  const getAnalyticItems = useCallback(async (params?: AnalyticParams): Promise<AnalyticResponse | null> => {
    const request = ++itemsRequest.current;
    setIsLoading(true);
    setError(null);
    try {
      const preparedParams = prepareParams(params);
      const result = await analyticService.getAnalyticItems(preparedParams);
      if (request === itemsRequest.current) setAnalyticData(result);
      return result;
    } catch (err) {
      if (request !== itemsRequest.current) return null;
      setError(err instanceof Error ? err.message : 'Unknown error');
      return null;
    } finally {
      if (request === itemsRequest.current) setIsLoading(false);
    }
  }, [prepareParams]);

  const getSellInfo = useCallback(async (params?: AnalyticParams): Promise<SellInfoResponse | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const preparedParams = prepareParams(params);
      const result = await analyticService.getSellInfo(preparedParams);
      setSellInfoData(result);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [prepareParams]);

  const getInvestmentDynamic = useCallback(async (params?: AnalyticParams): Promise<GraphResponse | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const preparedParams = prepareParams(params);
      const result = await analyticService.getInvestmentDynamic(preparedParams);
      setInvestmentDynamicData(result);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [prepareParams]);

  const getDebtDynamic = useCallback(async (params?: AnalyticParams): Promise<DebtDynamicResponse | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const preparedParams = prepareParams(params);
      const result = await analyticService.getDebtDynamic(preparedParams);
      setDebtDynamicData(result);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [prepareParams]);

  const getScheduleAnalityc = useCallback(async (year: number): Promise<ScheduleAnalitycResponse[] | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await analyticService.getScheduleAnalityc(year);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [prepareParams]);

  return {
    isLoading,
    error,
    analyticData,
    sellInfoData,
    investmentDynamicData,
    debtDynamicData,
    getAnalyticItems,
    getSellInfo,
    getInvestmentDynamic,
    getDebtDynamic,
    getScheduleAnalityc
  };
};

export default useAnalytic;