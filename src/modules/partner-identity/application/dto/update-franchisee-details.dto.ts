import {
  IsDateString,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
} from "class-validator";

/**
 * Admin edit of a franchisee's identity/contact details. Credentials
 * (password, refreshToken, mustChangePassword) and the signature are
 * deliberately out of scope — password recovery goes through the
 * resend-credentials valve.
 */
export class UpdateFranchiseeDetailsDto {
  @IsOptional() @IsString() @IsNotEmpty() name?: string;
  @IsOptional() @IsDateString() dob?: string;
  @IsOptional() @IsString() bloodGroup?: string;
  @IsOptional() @IsString() communicationAddress?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() state?: string;
  @IsOptional() @IsString() pincode?: string;
  @IsOptional() @IsString() @IsNotEmpty() phone?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() education?: string;
  @IsOptional() @IsString() occupation?: string;
  @IsOptional() @IsString() reference?: string;
}
