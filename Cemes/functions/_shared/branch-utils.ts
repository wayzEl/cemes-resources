import { cemesApi } from "./cemes-api.js";

export async function getBranches(): Promise<{ name: string; entityUnit: number; }[]> {
  // In a real application, this would be cached.
  const loginResponse = await cemesApi.login({ username: "TestInvestor", password: "@Cemes2030." });
  if (loginResponse.success && loginResponse.data) {
    // This is a placeholder for mapping branch names to entity units.
    // In a real application, the API would provide the entity unit.
    const branchData = loginResponse.data.userDataViewModel.branchNames.map((name, index) => ({
      name,
      entityUnit: index + 1 // Placeholder entity unit
    }));
    return branchData;
  }
  return [];
}

export async function getBranchByName(branchName: string): Promise<{ name: string; entityUnit: number; } | undefined> {
  const branches = await getBranches();
  return branches.find(b => b.name === branchName);
}
