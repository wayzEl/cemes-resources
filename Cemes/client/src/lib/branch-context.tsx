import React, { createContext, useContext, useState, ReactNode, useEffect } from "react";
import { useAuth } from "./auth.js";
import { useQuery } from "@tanstack/react-query";

interface Branch {
  id: string;
  name: string;
  entityUnit: number;
  entity?: number;
}

interface BranchesApiResponse {
  success: boolean;
  count: number;
  branches: Branch[];
  lastUpdated: string;
  error?: string;
}

// Removed hardcoded ENTITY_UNIT_MAP - now using dynamic API data

interface BranchContextType {
  branches: Branch[];
  selectedBranch: Branch | null;
  setSelectedBranch: (branch: Branch | null) => void;
  selectedEntityUnit: number | null;
  isLoadingBranches: boolean;
  branchesData?: BranchesApiResponse;
}

const BranchContext = createContext<BranchContextType | undefined>(undefined);

export function BranchProvider({ children }: { children: ReactNode }) {
  const [selectedBranch, setSelectedBranch] = useState<Branch | null>(null);
  const [availableBranches, setAvailableBranches] = useState<Branch[]>([]);
  const { user } = useAuth();

  // Fetch all branches from CEMES API
  const { data: branchesData, isLoading: isLoadingBranches } = useQuery<BranchesApiResponse>({
    queryKey: ['cemes-branches'],
    queryFn: async () => {
      console.log('🔄 Fetching branches from API...');
      const response = await fetch('/api/branches/cemes-branches');
      if (!response.ok) throw new Error('Failed to fetch branches');
      const data = await response.json();
      console.log(`✅ Received ${data.count} branches from API`);
      return data;
    },
    staleTime: 3600000, // Cache for 1 hour
    refetchInterval: 3600000, // Refetch every hour
  });

  // Generate branches from user's authenticated branch list using dynamic API data
  useEffect(() => {
    if (!branchesData?.branches) return;

    // Normalize helper for robust matching against API branch names
    const normalize = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

    // Create a map of normalized branch names to full API branch objects
    const normalizedBranchMap = new Map(
      branchesData.branches.map(branch => [normalize(branch.name), branch])
    );

    if (user?.branchNames && user.branchNames.length > 0) {
      // Filter branches to only include user's accessible branches, using case-insensitive matching
      const userBranches: Branch[] = user.branchNames
        .map(originalName => {
          const match = normalizedBranchMap.get(normalize(originalName));
          if (!match) {
            console.warn(`⚠️ Branch "${originalName}" not found in CEMES API data (after normalization)`);
            return null;
          }
          return {
            id: match.id,
            name: match.name,
            entityUnit: match.entityUnit,
            entity: match.entity,
          } as Branch;
        })
        .filter((branch): branch is Branch => branch !== null)
        // Ensure deterministic ordering A→Z by name for the selector
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

      console.log(`📋 User has access to ${userBranches.length} branches:`, userBranches.map(b => b.name));
      setAvailableBranches(userBranches);
    } else if (user && !user.branchNames) {
      // Admin users get access to ALL branches
      const adminBranches = [...branchesData.branches]
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      console.log(`🔑 Admin access: showing all ${adminBranches.length} branches`);
      setAvailableBranches(adminBranches);
    }
  }, [user?.branchNames, branchesData?.branches]);

  // Set default branch when branches are available
  useEffect(() => {
    if (availableBranches.length > 0 && !selectedBranch) {
      // Try to restore from localStorage first
      const saved = localStorage.getItem('selectedBranch');
      if (saved) {
        try {
          const branch = JSON.parse(saved);
          const validBranch = availableBranches.find(b => b.id === branch.id);
          if (validBranch) {
            setSelectedBranch(validBranch);
            return;
          }
        } catch (e) {
          // Invalid saved data, ignore
        }
      }
      
      // Default to first available branch
      setSelectedBranch(availableBranches[0]);
    }
  }, [availableBranches, selectedBranch]);

  const handleSetSelectedBranch = (branch: Branch | null) => {
    setSelectedBranch(branch);
    if (branch) {
      localStorage.setItem('selectedBranch', JSON.stringify(branch));
    } else {
      localStorage.removeItem('selectedBranch');
    }
  };

  const value: BranchContextType = {
    branches: availableBranches,
    selectedBranch,
    setSelectedBranch: handleSetSelectedBranch,
    selectedEntityUnit: selectedBranch?.entityUnit || null,
    isLoadingBranches,
    branchesData,
  };

  return (
    <BranchContext.Provider value={value}>
      {children}
    </BranchContext.Provider>
  );
}

export function useBranch() {
  const context = useContext(BranchContext);
  if (context === undefined) {
    throw new Error('useBranch must be used within a BranchProvider');
  }
  return context;
}