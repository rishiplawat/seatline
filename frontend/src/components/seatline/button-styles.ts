import { cva, type VariantProps } from 'class-variance-authority'

export const buttonStyles = cva(
  'inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-[background-color,color,transform,box-shadow] duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 aria-disabled:pointer-events-none aria-disabled:opacity-45',
  {
    variants: {
      variant: {
        lime: 'bg-lime text-lime-foreground hover:bg-lime/85',
        ink: 'bg-ink text-ink-foreground hover:bg-ink/85',
        outline:
          'border border-input bg-transparent text-foreground hover:bg-muted',
        outlineOnInk:
          'border border-ink-border bg-transparent text-ink-foreground hover:bg-ink-foreground/10',
        ghost: 'bg-transparent text-foreground hover:bg-muted',
      },
      size: {
        sm: 'h-9 px-4 text-sm',
        md: 'h-11 px-5 text-sm',
        lg: 'h-13 px-7 text-base',
      },
    },
    defaultVariants: { variant: 'ink', size: 'md' },
  },
)

export type ButtonStyleProps = VariantProps<typeof buttonStyles>
