import { useId, useState } from "react";
import type { FormEvent } from "react";
import { useIntlayer } from "react-intlayer";

import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  BOARD_DESCRIPTION_MAX,
  BOARD_NAME_MAX,
  RELEASE_TYPES,
} from "@/lib/board-items";
import type { ReleaseType } from "@/lib/board-items";
import { Button } from "@/registry/ui/button";

export interface BoardFields {
  name: string;
  releaseType: ReleaseType | null;
  description: string | null;
}

const NONE = "none";

const BoardForm = ({
  title,
  submitLabel,
  initial,
  onSubmit,
  onCancel,
}: {
  title: string;
  submitLabel: string;
  initial: BoardFields;
  onSubmit: (fields: BoardFields) => Promise<void>;
  onCancel: () => void;
}) => {
  const content = useIntlayer("boards");
  const id = useId();
  const [name, setName] = useState(initial.name);
  const [releaseType, setReleaseType] = useState<ReleaseType | typeof NONE>(
    initial.releaseType ?? NONE
  );
  const [description, setDescription] = useState(initial.description ?? "");
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || pending) {
      return;
    }
    setPending(true);
    setFailed(false);
    try {
      await onSubmit({
        name: name.trim(),
        releaseType: releaseType === NONE ? null : releaseType,
        description: description.trim() || null,
      });
    } catch {
      setFailed(true);
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>{content.name}</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={BOARD_NAME_MAX}
          placeholder={content.namePlaceholder.value}
          required
          autoFocus
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-release`}>{content.releaseType}</Label>
        <Select
          value={releaseType}
          onValueChange={(value) => {
            if (value) {
              setReleaseType(value);
            }
          }}
        >
          <SelectTrigger id={`${id}-release`} className="w-full">
            <SelectValue>
              {releaseType === NONE
                ? content.releaseNone
                : content.releaseTypes[releaseType]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={NONE}>{content.releaseNone}</SelectItem>
              {RELEASE_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {content.releaseTypes[type]}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-description`}>{content.description}</Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={BOARD_DESCRIPTION_MAX}
        />
      </div>
      {failed && (
        <p role="alert" className="text-destructive text-sm">
          {content.failed}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {content.cancel}
        </Button>
        <Button type="submit" disabled={pending || !name.trim()}>
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
};

/** Name, release type and description of a new or existing board. */
export const BoardFormDialog = ({
  open,
  onOpenChange,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  submitLabel: string;
  initial: BoardFields;
  /** Resolves once saved (the dialog closes); rejects to show an error. */
  onSubmit: (fields: BoardFields) => Promise<void>;
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      {/* Remounted on each opening, so it starts from `initial`. */}
      {open && <BoardForm {...form} onCancel={() => onOpenChange(false)} />}
    </DialogContent>
  </Dialog>
);
