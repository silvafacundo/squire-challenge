import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsIn, IsInt, Min, ValidateNested } from 'class-validator';
import { StepKind } from '../../common/steps';

export class StepDto {
  @IsIn(['busy', 'free'])
  kind: StepKind;

  @IsInt()
  @Min(1)
  durationMin: number;
}

export class ReplaceStepsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StepDto)
  steps: StepDto[];
}
