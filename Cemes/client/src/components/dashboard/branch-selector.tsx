import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBranch } from "@/lib/branch-context";
import { Building2 } from "lucide-react";

export default function BranchSelector() {
  const { branches, selectedBranch, setSelectedBranch } = useBranch();

  return (
    <div className="flex items-center space-x-2">
      <Building2 className="h-4 w-4 text-gray-500" />
      <Select
        value={selectedBranch?.id || "all"}
        onValueChange={(branchId) => {
          if (branchId === "all") {
            setSelectedBranch(null);
          } else {
            const branch = branches.find(b => b.id === branchId);
            setSelectedBranch(branch || null);
          }
        }}
      >
        <SelectTrigger className="w-48">
          <SelectValue placeholder="Select Branch" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Branches</SelectItem>
          {[...branches]
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
            .map((branch) => (
            <SelectItem key={branch.id} value={branch.id}>
              {branch.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}