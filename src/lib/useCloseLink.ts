import { useNavigate, useSearchParams } from 'react-router-dom';

/** Closes a form that a ?new= or ?edit= link opened: back to the page the link was on, or just a clean address when it was opened directly. */
export function useCloseLink() {
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  return () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else setParams({}, { replace: true });
  };
}
