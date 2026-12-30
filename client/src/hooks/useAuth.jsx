import { createContext, useContext, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/endpoints.js';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: authApi.me,
    staleTime: 60 * 1000,
    retry: false
  });

  const user = data?.user || null;

  const setUser = useCallback(
    (nextUser) => {
      queryClient.setQueryData(['auth', 'me'], { user: nextUser });
    },
    [queryClient]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      queryClient.setQueryData(['auth', 'me'], { user: null });
      queryClient.removeQueries({ queryKey: ['apps'] });
      queryClient.removeQueries({ queryKey: ['bookmarks'] });
      queryClient.removeQueries({ queryKey: ['admin'] });
      queryClient.invalidateQueries({ queryKey: ['hub'] });
    }
  }, [queryClient]);

  return (
    <AuthContext.Provider value={{ user, isLoading, setUser, logout, refetchUser: refetch }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
