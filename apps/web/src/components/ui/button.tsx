"use client";

import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const variants = cva(
  "relative inline-flex select-none items-center justify-center gap-2 rounded-control font-sans text-[14px] font-semibold leading-5 transition-[transform,background-color,border-color] duration-[120ms] active:translate-y-px disabled:pointer-events-none disabled:opacity-40",
  {
    variants: {
      variant: {
        primary: "bg-white text-black hover:bg-fog",
        secondary: "border border-graphite bg-ash text-white hover:border-white",
        ghost: "bg-transparent text-white hover:bg-ash",
        danger: "hazard-edge border-2 border-white bg-black text-white hover:bg-charcoal",
      },
      size: { md: "h-10 px-4", lg: "h-12 px-5 text-[16px]", sm: "h-8 px-3 text-[12px]" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof variants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ className, variant, size, asChild, loading, children, disabled, ...props }, ref) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp ref={ref} className={cn(variants({ variant, size }), "min-h-10", size === "lg" && "min-h-12", className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {asChild ? children : <>{loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}{children}</>}
    </Comp>
  );
});
